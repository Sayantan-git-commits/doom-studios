import asyncio
import json
import sys
import tempfile
import subprocess
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch
import studio_mcp as s

class InstallerTests(unittest.TestCase):
    def run_installer(self,home,root):
        script="const fs=require('node:fs');const options=JSON.parse(fs.readFileSync(0,'utf8'));try{require('./install-mcp.cjs').install(options)}catch(e){console.error(e.message);process.exitCode=1}"
        return subprocess.run(['node','-e',script],input=json.dumps({'home':str(home),'root':str(root),'python':sys.executable}),text=True,capture_output=True,cwd=s.ROOT,timeout=20)

    def test_install_and_reinstall_preserve_other_settings(self):
        with tempfile.TemporaryDirectory() as tmp:
            home=Path(tmp);root=home/'studio';root.mkdir()
            config=home/'.codex'/'config.toml';config.parent.mkdir()
            original='model = "existing-model"\n[mcp_servers.other]\ncommand = "other-server"\n'
            config.write_text(original,encoding='utf-8')
            result=self.run_installer(home,root)
            self.assertEqual(result.returncode,0,result.stderr)
            saved=config.read_text(encoding='utf-8')
            data=tomllib.loads(saved)
            entry=data['mcp_servers'].pop('live-poster-studio')
            self.assertEqual(data,tomllib.loads(original))
            self.assertEqual(entry['command'],sys.executable)
            self.assertEqual(entry['args'],[str(root/'studio_mcp.py')])
            backups=list(config.parent.glob('*.studio-backup-*'))
            self.assertEqual(len(backups),1)
            self.assertEqual(backups[0].read_text(encoding='utf-8'),original)
            # Literal quoted TOML table names are valid and must not be duplicated.
            saved=saved.replace('[mcp_servers.live-poster-studio]',"[mcp_servers.'live-poster-studio']")
            config.write_text(saved,encoding='utf-8')
            result=self.run_installer(home,root)
            self.assertEqual(result.returncode,0,result.stderr)
            self.assertEqual(config.read_text(encoding='utf-8'),saved)
            self.assertEqual(len(list(config.parent.glob('*.studio-backup-*'))),1)

    def test_stale_or_malformed_codex_fails_before_writes(self):
        for case in ('command','args','malformed'):
            with self.subTest(case=case),tempfile.TemporaryDirectory() as tmp:
                home=Path(tmp);root=home/'studio';root.mkdir()
                config=home/'.codex'/'config.toml';config.parent.mkdir()
                cursor=home/'.cursor'/'mcp.json';cursor.parent.mkdir();cursor.write_text('{"mcpServers":{}}',encoding='utf-8')
                command='old-python.exe' if case=='command' else sys.executable
                args=['old-server.py'] if case=='args' else [str(root/'studio_mcp.py')]
                original='[mcp_servers."live-poster-studio"]\ncommand = '+json.dumps(command)+'\nargs = '+json.dumps(args)+'\n'
                if case=='malformed':original='[invalid TOML'
                config.write_text(original,encoding='utf-8')
                result=self.run_installer(home,root)
                self.assertNotEqual(result.returncode,0)
                self.assertIn('No configuration was changed',result.stderr)
                self.assertEqual(config.read_text(encoding='utf-8'),original)
                self.assertEqual(json.loads(cursor.read_text()),{'mcpServers':{}})
                self.assertFalse((root/'mcp-client.json').exists())
                self.assertEqual(list(config.parent.glob('*.studio-backup-*')),[])

class StudioTests(unittest.TestCase):
    def test_data_tools_render_and_roundtrip(self):
        options=s.data_design_options()
        self.assertIn('area',options['chartTypes'])
        table=s.create_post_table({'columns':[{'key':'name','label':'Name'}], 'rows':[{'name':'Example'}]})
        chart=s.create_post_chart({'type':'area','data':[{'x':0,'y':1},{'x':2,'y':3}]})
        self.assertEqual(chart['domain']['x'],[0,2])
        p=s.get_post_template('tpl-001')
        p['layers']=table['layers']+chart['layers']
        rendered=s.bridge('render',project=p)
        self.assertIn('<polyline',rendered['svg'])
        self.assertIn('dataComponent',rendered['project']['layers'][0])
        with self.assertRaises(s.ToolError):
            s.create_post_chart({'type':'line','data':[{'x':0,'y':None}]})

    def test_every_component_example_and_minimal_type(self):
        options=s.component_design_options()
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'OUTPUT',Path(tmp)):
            for layer in options['examples']:
                with self.subTest(example=layer['type']):
                    result=s.create_post_component('Example',[layer])
                    self.assertEqual(result['layers'][0]['type'],layer['type'])
            for kind in options['types']:
                with self.subTest(minimal=kind):
                    layer={'type':kind}
                    if kind=='image':layer['src']='studio-asset:logo'
                    result=s.create_post_component('Minimal',[layer])
                    self.assertEqual(len(result['layers']),1)
            result=s.create_post_component('Overrides',[{'type':'text','text':'Hello','font':'Georgia','weight':400,'align':'right','size':48}, {'type':'ribbon','fold':30,'curve':10}, {'type':'sticker','points':8}])
            self.assertEqual(result['layers'][0]['font'],'Georgia')
            self.assertEqual(result['layers'][0]['size'],48)
            self.assertEqual(result['layers'][1]['fold'],30)
            self.assertEqual(result['layers'][2]['points'],8)
            for layer,message in [({'type':'text','font':'Unknown Font'},'Invalid font'),({'type':'image'},'Invalid image source'),({'type':'ribbon','fold':999},'Invalid ribbon'),({'type':'sticker','points':1},'Invalid sticker')]:
                with self.assertRaisesRegex(s.ToolError,message):s.create_post_component('Invalid',[layer])

    def test_catalog_and_invalid_template(self):
        self.assertEqual(len(s.list_post_templates()),150)  # 1,280 templates; an unfiltered list shows the first 150
        found=s.list_post_templates('sale')
        self.assertTrue(any(t['id'].startswith('lib-') for t in found))
        self.assertTrue(s.get_post_template(next(t['id'] for t in found if t['id'].startswith('lib-')))['layers'])
        with self.assertRaises(s.ToolError):s.get_post_template('nonexistent')

    def test_component_and_draft_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'OUTPUT',Path(tmp)):
            c=s.create_post_component('Original badge',[{'type':'shape','shape':'circle','x':100,'y':400,'w':160,'h':160,'color':'#2455e8'}])
            self.assertTrue(Path(c['file']).is_file())
            self.assertEqual(s.list_post_components()[0]['id'],c['id'])
            self.assertEqual(s.get_post_component(c['id'])['layers'],c['layers'])
            p=s.get_post_template('tpl-001')
            p['layers'].extend(c['layers'])
            r=s.create_post_draft(p,'Internal MCP verification draft.')
            self.assertFalse(r['published'])
            self.assertEqual(r['visual_review'],'NOT_RUN')
            self.assertTrue(all(Path(f).is_file() for f in r['files'].values()))
            saved=json.loads(Path(r['files']['project.json']).read_text(encoding='utf-8'))
            self.assertEqual(saved['background']['seed'],p['background']['seed'])
            self.assertEqual(saved['layers'][-1]['id'],c['layers'][0]['id'])

    def test_bad_inputs_do_not_write(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'OUTPUT',Path(tmp)):
            with self.assertRaises(s.ToolError):s.create_post_draft({},'word '*51)
            with self.assertRaises(s.ToolError):s.create_post_component('invalid',[{'type':'script'}])
            with self.assertRaises(s.ToolError):s.create_post_component('remote',[{'type':'image','src':'https://example.com/a.png'}])
            with self.assertRaises(s.ToolError):s.create_post_component('empty',[])
            with self.assertRaises(s.ToolError):s.get_post_component('../../outside')
            self.assertEqual(list(Path(tmp).iterdir()),[])

    def test_3d_objects_from_settings_code_and_files(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'OUTPUT',Path(tmp)):
            reply=s.create_3d_object({'shape':'text','text':'Hi','color':'#35e083'},name='Hi')
            facts=json.loads(reply[0])
            self.assertTrue(reply[1].data.startswith(b'\xff\xd8'))
            self.assertLess(len(reply[0]),3000) # agents must not receive megabytes of picture data
            self.assertEqual(facts['layer']['src'],'studio-3d:'+facts['object_id'])
            brighter=json.loads(s.create_3d_object({'lights':{'main':{'power':5}}},based_on=facts['object_id'])[0])
            self.assertEqual(brighter['settings']['lights']['main']['power'],5)
            self.assertEqual(brighter['settings']['lights']['main']['x'],facts['settings']['lights']['main']['x'])
            self.assertEqual(brighter['settings']['text'],'Hi')
            made=json.loads(s.create_3d_model(s.CODE_EXAMPLE,'Coin',{'camera':{'yaw':20}})[0])
            self.assertEqual(made['model']['parts'],2)
            self.assertIn('export default',s.get_3d_object(made['object_id'])[1])
            model=Path(tmp)/'shape.obj'
            model.write_text('v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 2 3 4\nf 1 4 3\n')
            self.assertEqual(json.loads(s.import_3d_model(str(model),'Shape')[0])['model']['triangles'],4)
            self.assertEqual(len(s.list_3d_objects()),4)
            # On a post: kept as a live object, drawn tilted, and reusable in a component.
            project=s.get_post_template('tpl-001')
            project['layers'].append({**made['layer'],'rotateY':35})
            self.assertTrue(s.preview_post(project)[1].data.startswith(b'\xff\xd8'))
            draft=s.create_post_draft(project,'A draft with a 3D coin.')
            self.assertEqual(draft['warnings'],[])
            self.assertTrue(Path(draft['files']['post.png']).read_bytes().startswith(b'\x89PNG'))
            layer=json.loads(Path(draft['files']['project.json']).read_text(encoding='utf-8'))['layers'][-1]
            self.assertEqual(layer['model3d']['of'],s.studio_3d.quick_hash(layer['src']))
            self.assertTrue(layer['tilt3d']['src'].startswith('data:image/webp'))
            component=s.create_post_component('With coin',[made['layer']])
            self.assertEqual(component['layers'][0]['src'],made['layer']['src'])
            self.assertNotIn('model3d',component['layers'][0])

    def test_3d_mistakes_are_explained_and_save_nothing(self):
        three="import * as THREE from 'three';\n"
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'OUTPUT',Path(tmp)):
            for code,message in [('export default 5','must "export default"'),(three+'export default () => {\n  missing();\n};','missing is not defined.*line 3'),
                                 (three+'export default','SyntaxError.*line 2'),("import 'three/addons/nope.js'; export default 1",'not available: three/addons/nope.js'),
                                 (three+'export default () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial());','Custom shaders')]:
                with self.subTest(code=code),self.assertRaisesRegex(s.ToolError,message):s.create_3d_model(code,'Wrong')
            for settings,message in [({'finsh':'metal'},'Unknown setting "finsh"'),({'finish':'gold'},'finish must be one of'),({'color':'red'},'must look like'),({'shape':'model'},'create_3d_model'),({'camera':{'fow':3}},'camera must be')]:
                with self.subTest(settings=settings),self.assertRaisesRegex(s.ToolError,message):s.create_3d_object(settings)
            for path,message in [('model.glb','full path'),(str(Path(tmp)/'none.glb'),'not found'),(str(s.ROOT/'studio_mcp.py'),'file types')]:
                with self.subTest(path=path),self.assertRaisesRegex(s.ToolError,message):s.import_3d_model(path,'Wrong')
            project=s.get_post_template('tpl-001');project['layers'].append({'type':'image','id':'x','src':'studio-3d:'+'0'*32})
            with self.assertRaisesRegex(s.ToolError,'3D object not found'):s.create_post_draft(project,'Missing object.')
            self.assertEqual(list(Path(tmp).iterdir()),[])

    def test_3d_code_is_shut_in_and_stopped(self):
        probe="""export default async () => {
          const open = [];
          for (const url of ['https://example.com/', 'http://127.0.0.1:8770/index.html', '/studio_db.py', '/assets.js', '/lib3d/..%2f..%2fAGENTS.md', 'file:///C:/Windows/win.ini'])
            try { if ((await fetch(url)).ok) open.push(url); } catch {}
          try { const w = new WebSocket('wss://example.com'); await new Promise((ok, no) => { w.onopen = ok; w.onerror = no; }); open.push('socket'); } catch {}
          if (typeof RTCPeerConnection !== 'undefined') open.push('rtc');
          throw Error('reached: [' + open + ']');
        };"""
        with tempfile.TemporaryDirectory() as tmp, patch.object(s,'OUTPUT',Path(tmp)):
            with self.assertRaisesRegex(s.ToolError,r'reached: \[\]'):s.create_3d_model(probe,'Probe')
        with self.assertRaisesRegex(s.studio_3d.Studio3DError,'endless loop'):
            s.studio_3d.run({'kind':'make','params':{},'preset':'made','frame':700,'back':'#ffffff','code':True},code='export default () => { while (true) {} };',timeout=4)

    def test_real_stdio_from_other_directory(self):
        async def check():
            from mcp import Client, StdioServerParameters
            params=StdioServerParameters(command=sys.executable,args=[str(s.ROOT/'studio_mcp.py')],cwd=tempfile.gettempdir())
            async with Client(params) as client:
                tools=await client.list_tools()
                names={t.name for t in tools.tools} if hasattr(tools,'tools') else {t.name for t in tools}
                self.assertIn('create_post_component',names)
                self.assertIn('create_post_draft',names)
                self.assertIn('matplotlib_plot_options',names)
                self.assertIn('create_matplotlib_plot',names)
                self.assertIn('create_plot',names)
                self.assertIn('market_data_options',names)
                self.assertIn('fetch_market_data',names)
                self.assertLessEqual({'three_d_options','create_3d_object','create_3d_model','import_3d_model','list_3d_objects','get_3d_object','preview_post'},names)
                ball=await client.call_tool('create_3d_object',{'settings':{'shape':'ball'}})
                self.assertFalse(ball.is_error)
                self.assertEqual([c.type for c in ball.content],['text','image'])
                for kept in (s.OUTPUT/'3d'/json.loads(ball.content[0].text)['object_id']).iterdir(): kept.unlink()
                (s.OUTPUT/'3d'/json.loads(ball.content[0].text)['object_id']).rmdir()
                mkt_opts=await client.call_tool('market_data_options',{})
                self.assertFalse(mkt_opts.is_error)
                result=await client.call_tool('studio_health',{})
                self.assertFalse(result.is_error)
                opts_res=await client.call_tool('data_design_options',{})
                self.assertFalse(opts_res.is_error)
                self.assertIn('matplotlib',' '.join(c.text for c in opts_res.content if hasattr(c,'text')))
                mpl_res=await client.call_tool('create_matplotlib_plot',{'spec':{'type':'multi-line','dataText':'Day,A,B\nMon,10,12\nTue,14,15'}})
                self.assertFalse(mpl_res.is_error)
                mpl_json=json.loads(''.join(c.text for c in mpl_res.content if hasattr(c,'text')))
                self.assertNotIn('imageDataUrl',mpl_json)
                self.assertTrue(mpl_json['layer']['src'].startswith('data:image/png;base64,'))
                uni_svg=await client.call_tool('create_plot',{'spec':{'type':'bar','data':[{'label':'A','value':10},{'label':'B','value':20}]},'engine':'svg'})
                self.assertFalse(uni_svg.is_error)
                uni_spec_mpl=await client.call_tool('create_plot',{'spec':{'type':'bar','engine':'matplotlib','dataText':'K,V\nA,10\nB,20'}})
                self.assertFalse(uni_spec_mpl.is_error)
                self.assertIn('mpl-plot-',' '.join(c.text for c in uni_spec_mpl.content if hasattr(c,'text')))
                uni_lollipop=await client.call_tool('create_plot',{'spec':{'type':'lollipop','dataText':'K,V\nA,10\nB,20'}})
                self.assertFalse(uni_lollipop.is_error)
                self.assertEqual(json.loads(''.join(c.text for c in uni_lollipop.content if hasattr(c,'text')))['engine'],'svg')
                uni_mpl=await client.call_tool('create_plot',{'spec':{'type':'donut','dataText':'K,V\nEq,60\nCash,40'}})
                self.assertFalse(uni_mpl.is_error)
                # Full MCP pipeline test: insert Matplotlib plot layer into a template and save draft SVG+JSON
                tpl=json.loads(''.join(c.text for c in (await client.call_tool('get_post_template',{'template_id':'tpl-001'})).content if hasattr(c,'text')))
                tpl['layers'].append(mpl_json['layer'])
                draft_res=await client.call_tool('create_post_draft',{'project':tpl,'caption':'Sample verified chart draft for review.'})
                self.assertFalse(draft_res.is_error)
                draft_json=json.loads(''.join(c.text for c in draft_res.content if hasattr(c,'text')))
                draft_dir=Path(draft_json['files']['project.json']).parent
                try:
                    self.assertTrue((draft_dir/'post.svg').is_file())
                finally:
                    for p_file in draft_dir.iterdir(): p_file.unlink()
                    draft_dir.rmdir()
                result=await client.call_tool('get_post_template',{'template_id':'does-not-exist'})
                self.assertTrue(result.is_error)
                self.assertIn('Unknown template',' '.join(c.text for c in result.content if hasattr(c,'text')))
                for tool,args,message in [
                    ('create_post_component',{'name':'Bad font','layers':[{'type':'text','font':'Unknown Font'}]},'Invalid font settings'),
                    ('create_post_draft',{'project':{},'caption':''},'Caption must not be empty'),
                    ('get_post_component',{'component_id':'../outside'},'Invalid component ID'),
                ]:
                    result=await client.call_tool(tool,args)
                    self.assertTrue(result.is_error)
                    self.assertIn(message,' '.join(c.text for c in result.content if hasattr(c,'text')))
        asyncio.run(check())

if __name__=='__main__':unittest.main()
