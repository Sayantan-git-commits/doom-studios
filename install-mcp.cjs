'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
function codexEntryStatus(content,entry,python){
  // Parse TOML rather than guessing table boundaries or quoting with a regex.
  // The helper emits only a status; other settings and credentials stay private.
  const code="import sys,json,tomllib; r=json.load(sys.stdin); c=tomllib.loads(r['content']); e=c.get('mcp_servers',{}).get('live-poster-studio'); print('missing' if e is None else 'matching' if isinstance(e,dict) and e.get('command')==r['entry']['command'] and e.get('args')==r['entry']['args'] else 'stale')";
  const result=spawnSync(python,['-c',code],{input:JSON.stringify({content,entry}),encoding:'utf8',timeout:10000});
  if(result.error||result.status!==0)throw Error('Could not validate Codex TOML. No configuration was changed.');
  const status=result.stdout.trim();
  if(!['missing','matching','stale'].includes(status))throw Error('Unexpected Codex validation response.');
  return status;
}
function install({home=os.homedir(),root=__dirname,python=path.join(home,'AppData','Local','Programs','Python','Python313','python.exe')}={}){
const name='live-poster-studio';
if(!fs.existsSync(python))throw Error('System Python 3.13 not found; configure its installed path first.');
const entry={command:python,args:[path.join(root,'studio_mcp.py')]};
const codex=path.join(home,'.codex','config.toml');
const content=fs.existsSync(codex)?fs.readFileSync(codex,'utf8').replace(/^\uFEFF/,''):null;
const codexStatus=content===null?null:codexEntryStatus(content,entry,python);
if(codexStatus==='stale')throw Error('Existing Codex live-poster-studio command or args differs from this installation. Correct that entry or remove it and rerun. No configuration was changed.');
const stamp=new Date().toISOString().replace(/[:.]/g,'-');
function backup(file){fs.copyFileSync(file,file+'.studio-backup-'+stamp);}
const targets=[path.join(home,'.cursor','mcp.json'),path.join(home,'.claude.json'),path.join(home,'.gemini','settings.json'),path.join(home,'.gemini','antigravity','mcp_config.json'),path.join(root,'..','.agents','mcp_config.json')];
for(const file of targets){
  if(!fs.existsSync(file))continue;
  const data=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  data.mcpServers??={};
  if(JSON.stringify(data.mcpServers[name])===JSON.stringify(entry)){console.log('Already configured: '+file);continue;}
  if(data.mcpServers[name])throw Error('Existing Studio entry differs: '+file);
  backup(file);data.mcpServers[name]=entry;
  fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n');console.log('Configured: '+file);
}
if(content!==null){
  if(codexStatus==='missing'){
    backup(codex);
    fs.appendFileSync(codex,'\n[mcp_servers.live-poster-studio]\ncommand = '+JSON.stringify(python)+'\nargs = ['+JSON.stringify(entry.args[0])+']\nstartup_timeout_sec = 30\ntool_timeout_sec = 90\n');
    console.log('Configured: '+codex);
  }else console.log('Validated existing Studio entry: '+codex);
}
fs.writeFileSync(path.join(root,'mcp-client.json'),JSON.stringify({mcpServers:{[name]:entry}},null,2)+'\n');
}
if(require.main===module)install();
module.exports={install,codexEntryStatus};
