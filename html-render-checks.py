"""HTML to MP4 the way an agent does it: over MCP, with the finished file measured frame by frame.
Usage: python html-render-checks.py [marked|plain|rules|shared|web|timers|framed|sound|glass] [output folder]   Needs a running Studio (STUDIO_URL, DOOM_STUDIO_DATA)."""
import asyncio, json, subprocess, sys, tempfile, time, wave
from pathlib import Path
import numpy as np
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

ROOT, W, H, FPS = Path(__file__).resolve().parent, 360, 640, 30
which = sys.argv[1] if len(sys.argv) > 1 else 'all'
out = Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp(prefix='doom-html-')); out.mkdir(parents=True, exist_ok=True)
ff = lambda *a: subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, a)], check=True, capture_output=True).stdout

def frames(mp4, w=W, h=H):
    raw = ff('-i', mp4, '-vf', 'scale=in_color_matrix=bt709:in_range=tv:out_range=pc,format=rgb24', '-f', 'rawvideo', '-')
    return np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3).astype(int)

def loud(mp4):
    a = np.frombuffer(ff('-i', mp4, '-ac', '1', '-ar', '8000', '-f', 's16le', '-'), np.int16) / 32768
    return lambda t0, t1: float(np.sqrt(np.mean(a[int(t0 * 8000):int(t1 * 8000)] ** 2)))

MARKED = '''<!doctype html><html><head><script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script><link rel="stylesheet" href="css/look.css"></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="3" data-width="360" data-height="640">
<video id="film" class="clip" src="assets/count.mp4" muted playsinline data-start="0.5" data-duration="2" data-media-start="0.2"></video>
<div id="bar"></div><div id="stripes"></div><div id="glass"></div><img id="pic" class="clip" src="assets/red.png" data-start="1" data-duration="1">
<audio id="tone" src="assets/tone.wav" data-start="1" data-duration="2" data-volume="1" data-automation='{"version":1,"lanes":[{"target":"volume","points":[{"t":0,"v":0.1},{"t":1,"v":0.1},{"t":1.1,"v":1}]}]}'></audio></div>
<script>window.__timelines=window.__timelines||{};const tl=gsap.timeline({paused:true});tl.fromTo("#bar",{x:0},{x:300,duration:3,ease:"none"},0);window.__timelines["main"]=tl;</script></body></html>'''
LOOK = '''*{margin:0}body{background:#fff}.clip{position:absolute}#film{left:20px;top:100px;width:320px;height:180px}#bar{position:absolute;left:0;top:20px;width:30px;height:40px;background:#000}
#stripes{position:absolute;left:0;top:400px;width:360px;height:100px;background:repeating-linear-gradient(90deg,#000 0 10px,#fff 10px 20px)}#glass{position:absolute;left:100px;top:400px;width:160px;height:100px;backdrop-filter:blur(20px)}
#pic{left:20px;top:540px;width:60px;height:60px;background:url("../assets/red.png")}'''
PLAIN = '''<h1 id="t">wait</h1><div class="css"></div><canvas id="c" width="360" height="100"></canvas>
<style>*{margin:0}body{background:#0000ff}.css{position:absolute;left:0;top:200px;width:30px;height:40px;background:#fff;animation:go 2s linear both}@keyframes go{to{transform:translateX(300px)}}#c{position:absolute;left:0;top:300px}#t{position:absolute;top:500px;left:20px;color:#ff0;font:700 60px Inter}</style>
<script>addEventListener('DOMContentLoaded',()=>{document.getElementById('t').textContent='READY';const g=document.getElementById('c').getContext('2d');
(function draw(ms){g.fillStyle='#f00';g.fillRect(0,0,360,100);g.fillStyle='#0f0';g.fillRect(0,0,ms/2000*360,100);requestAnimationFrame(draw)})(0);});</script>'''

async def film(call, **args):
    t = time.time(); job = json.loads((await call('render_html', args)).content[0].text); said = job
    while said['status'] in ('waiting', 'running'):
        await asyncio.sleep(.4); said = json.loads((await call('video_render_status', {'render_id': job['id']})).content[0].text)
    assert said['status'] == 'done', said
    to = out / f'{args["name"]}.mp4'; to.unlink(missing_ok=True)
    await call('video_render_status', {'render_id': job['id'], 'save_as': str(to)})
    return to, job, time.time() - t

def even(name, got, want, off):
    far = np.abs(np.array(got) - np.array(want)); assert far.max() <= off, f'{name}: frame {far.argmax()} is {got[far.argmax()]}, not {want[far.argmax()]}'

async def marked(call):
    base = Path(tempfile.mkdtemp(prefix='doom-page-')); (base / 'assets').mkdir(); (base / 'css').mkdir()
    (base / 'index.html').write_text(MARKED, encoding='utf-8'); (base / 'css/look.css').write_text(LOOK, encoding='utf-8')
    ff('-f', 'lavfi', '-i', "color=black:s=320x180:r=30:d=4,format=yuv420p,geq=lum='if(bitand(N,pow(2,floor(X/40))),235,16)':cb=128:cr=128", '-c:v', 'libx264', '-crf', '12', '-g', '48', base / 'assets/count.mp4')
    ff('-f', 'lavfi', '-i', 'color=red:s=64x64', '-frames:v', '1', base / 'assets/red.png'); ff('-f', 'lavfi', '-i', 'sine=440:d=3', base / 'assets/tone.wav')
    mp4, job, took = await film(call, folder=str(base), name='marked'); f = frames(mp4); assert len(f) == 90, len(f)
    even('the moving bar', [int(np.argmax(p[40, :, 0] < 128)) for p in f], [round(300 * n / 90) for n in range(90)], 1.01)
    count = lambda p: sum((p[190, 20 + 40 * b + 20].mean() > 128) << b for b in range(8))
    even('the footage', [count(f[n]) for n in range(15, 75)], [6 + n for n in range(60)], 0); assert f[10, 190, 180].mean() > 250 and f[80, 190, 180].mean() > 250, 'footage shows outside its time'
    glass = f[30, 450, 130:230].mean(1); plain = f[30, 450, 10:90].mean(1); assert glass.std() < 12 < 60 < plain.std(), ('glass', glass.std(), plain.std())
    assert f[45, 570, 50].tolist()[0] > 240 and f[45, 570, 50, 1] < 12 and f[20, 570, 50].mean() > 250, 'the picture'
    at = loud(mp4); assert at(.1, .9) < 1e-3 and .06 < at(1.2, 1.9) / at(2.3, 2.9) < .15, ('sound', at(.1, .9), at(1.2, 1.9), at(2.3, 2.9))
    print(f'marked page: 90 frames, bar, footage, glass, picture and sound right ({took:.0f} s)')

async def plain(call):
    a = dict(html=PLAIN, seconds=2, width=W, height=H)
    (mp4, job, took), = [await film(call, **a, name='plain')]; f = frames(mp4); assert len(f) == 60
    even('the CSS animation', [int(np.argmax(p[220, :, 0] > 128)) for p in f], [round(300 * n / 60) for n in range(60)], 1.01)
    even('the canvas', [int((p[350, :, 1] > 128).sum()) for p in f], [360 * n / 60 for n in range(60)], 1.6)
    assert (f[5, 500:600, :, 0] > 200).sum() > 800, 'the page\'s own start code did not run'
    shots = (await call('preview_html', {**a, 'moments': [0, 1]})).content; assert sum(c.type == 'image' for c in shots) == 2
    big, *_ = await film(call, **a, name='plain-4k', size='4k'); first = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', big], capture_output=True, text=True).stdout.strip()
    assert first == '2160,3840', first
    print(f'plain page: 60 frames, CSS, canvas and start code right; preview and 4K work ({took:.0f} s)')

async def shared(call):
    page = '''<body style="background:#fff;margin:0"><div id="b" style="position:absolute;top:100px;width:90px;height:120px;background:#000"></div><div style="position:absolute;top:900px;left:90px;font:900 120px Inter">Shared film</div><script>gsap.fromTo("#b",{x:0},{x:900,duration:6,ease:"none"})</script>'''
    mp4, job, took = await film(call, html=page, seconds=6, width=1080, height=1920, name='shared'); f = frames(mp4, 1080, 1920)[:, 160, :, 0]
    assert len(f) == 180, len(f); even('the bar', [int(np.argmax(p < 128)) for p in f], [round(900 * n / 180) for n in range(180)], 1.01)
    print(f'a 6 s film of 1080x1920 drawn by several browsers: all 180 frames in place ({took:.0f} s)')

async def web(call):
    page = '''<head><link href="https://fonts.googleapis.com/css2?family=Lobster&display=swap" rel="stylesheet"><script src="https://cdn.jsdelivr.net/npm/animejs@3.2.2/lib/anime.min.js"></script><script src="http://192.168.0.1/x.js"></script></head><body style="background:#fff;margin:0"><div id="w" style="position:absolute;top:60px;left:0;font:80px Lobster,monospace">Lobster</div><div id="b" style="position:absolute;top:300px;width:30px;height:40px;background:#000"></div><script>window.__hfAnime=[anime({targets:'#b',translateX:300,duration:2000,easing:'linear',autoplay:false})]</script>'''
    r = await call('preview_html', dict(html=page, seconds=2, width=W, height=H, moments=[1]))
    assert r.is_error and '192.168.0.1' in r.content[0].text, r.content[0].text
    mp4, job, took = await film(call, html=page.replace('<script src="http://192.168.0.1/x.js"></script>', ''), seconds=2, width=W, height=H, name='web'); f = frames(mp4)
    even('the anime.js bar', [int(np.argmax(p[320, :, 0] < 128)) for p in f], [round(300 * n / 60) for n in range(60)], 1.01)
    wide = np.where((f[30, 60:170, :, 0] < 128).any(0))[0].max(); assert 150 < wide < 290, f'Lobster was not used: {wide} px wide, monospace is 336'
    print('a page with a Google font and a library from a CDN: both drawn; an address on this network is refused')

TIMERS = """<body style="margin:0;background:#fff"><div id="n" style="position:absolute;top:0;left:0;width:0;height:40px;background:#000"></div>
<div id="late" style="position:absolute;top:100px;left:0;width:40px;height:40px;background:#000"></div><div id="css" style="position:absolute;top:200px;left:0;width:40px;height:40px;background:#000;transition:transform 1s linear"></div>
<div id="end" style="position:absolute;top:300px;left:0;width:360px;height:40px"></div><div id="raf" style="position:absolute;top:400px;left:0;width:0;height:40px;background:#000"></div>
<script>let n=0;const $=q=>document.getElementById(q);setInterval(()=>{$('n').style.width=(++n*12)+'px'},100);
setTimeout(async()=>{$('late').style.left='100px';await new Promise(r=>setTimeout(r,500));$('late').style.left='200px'},500);
setTimeout(()=>{$('css').style.transform='translateX(300px)'},500);$('css').addEventListener('transitionend',()=>{$('end').style.background='#000'});
let w=0;(function go(){$('raf').style.width=(w+=4)+'px';requestAnimationFrame(go)})()</script>"""
INNER = """<body style="margin:0;background:#00f"><style>@keyframes go{to{transform:translateX(200px)}}i{position:absolute;top:0;left:0;width:20px;height:100%;background:#fff;animation:go 2s linear both}</style><i></i>"""
FRAMES = """<body style="margin:0;background:#fff"><iframe src="parts/card.html" style="position:absolute;left:50px;top:50px;width:220px;height:100px;border:0"></iframe>
<iframe srcdoc="<body style='margin:0;background:#f00'><b id=b style='position:absolute;left:0;top:0;width:20px;height:50px;background:#fff'></b><script>setInterval(()=>{b.style.left=(parseInt(b.style.left)+10)+'px'},100)</script>" style="position:absolute;left:50px;top:300px;width:250px;height:50px;border:0"></iframe>"""
GLASS = """<body style="margin:0;background:repeating-linear-gradient(90deg,#000 0 20px,#fff 20px 40px)"><div style="position:absolute;left:60px;top:100px;width:240px;height:200px;border-radius:30px;background:rgba(255,0,0,.3);backdrop-filter:blur(6px)"><b style="position:absolute;left:100px;top:80px;width:40px;height:40px;background:#0f0"></b></div><div style="position:absolute;left:200px;top:120px;width:40px;height:40px;background:#00f"></div>"""

async def timers(call):
    mp4, job, took = await film(call, html=TIMERS, seconds=2, width=W, height=H, name='timers'); f = frames(mp4)[..., 0] < 128; assert len(f) == 60
    even('setInterval', [int(p[20].sum()) for p in f], [12 * int((n / 30 + 1e-6) / .1) for n in range(60)], 1)
    even('setTimeout in turn', [int(np.argmax(p[120])) for p in f], [0 if n < 15 else 100 if n < 30 else 200 for n in range(60)], 1)
    even('a transition begun by a timer', [int(np.argmax(p[220])) for p in f], [round(300 * min(1, max(0, n / 30 - .5))) for n in range(60)], 2)
    even('transitionend', [int(p[320].sum()) for p in f], [0 if n < 45 else 360 for n in range(60)], 0) if f[45, 320].all() else even('transitionend', [int(p[320].sum()) for p in f], [0 if n < 46 else 360 for n in range(60)], 0)
    steps = np.diff([int(p[420].sum()) for p in f]); assert (steps == 4).all(), ('requestAnimationFrame', steps.tolist())
    shot = (await call('preview_html', dict(html=TIMERS, seconds=2, width=W, height=H, moments=[1.75, .25]))).content; assert sum(c.type == 'image' for c in shot) == 2, shot
    print(f'timers: setInterval, setTimeout, a transition and what follows it, requestAnimationFrame: 60 frames right ({took:.0f} s)')

async def framed(call):
    base = Path(tempfile.mkdtemp(prefix='doom-page-')); (base / 'parts').mkdir(); (base / 'index.html').write_text(FRAMES, encoding='utf-8'); (base / 'parts/card.html').write_text(INNER, encoding='utf-8')
    mp4, job, took = await film(call, folder=str(base), seconds=2, width=W, height=H, name='framed'); f = frames(mp4); assert len(f) == 60
    even('the page from a file', [int(np.argmax(p[100, 52:, 0] > 128)) + 2 if p[100, 51, 0] < 128 else 0 for p in f], [round(200 * n / 60) for n in range(60)], 2.01)
    even('the page in srcdoc', [int(np.argmax(p[325, 50:300, 1] > 128)) for p in f], [10 * int((n / 30 + 1e-6) / .1) for n in range(60)], 1)
    page = '<body style="margin:0;background:#fff"><iframe src="https://example.com/" width="360" height="400" style="border:0"></iframe>'
    r = await call('preview_html', dict(html=page, seconds=1, width=W, height=H, moments=[0])); assert not r.is_error and 'still picture' in r.content[0].text, r.content[0].text
    from PIL import Image; import base64, io
    pic = np.asarray(Image.open(io.BytesIO(base64.b64decode(r.content[2].data))).convert('L')).astype(int); assert pic[:400].std() > 5, 'the web page is empty'
    r = await call('preview_html', dict(html=page.replace('example.com', 'localhost:8791'), seconds=1, width=W, height=H, moments=[0])); assert r.is_error and 'open web' in r.content[0].text, r.content[0].text
    print(f'pages in a page: a file and srcdoc move on the clock, a web page is a picture, this computer is refused ({took:.0f} s)')

async def sound(call):
    base = Path(tempfile.mkdtemp(prefix='doom-page-')); ff('-f', 'lavfi', '-i', 'sine=1000:d=0.25', '-af', 'apad=whole_dur=0.5', '-ar', '48000', base / 'beep.wav'); ff('-f', 'lavfi', '-i', 'sine=200:d=3', '-ar', '48000', base / 'low.wav')
    async def made(name, tag, chain=None, more='', seconds=3):
        fx = "data-fx-chain='" + json.dumps({'version': 1, 'nodes': chain}) + "'" if chain else ''
        (base / 'index.html').write_text(f'<body data-composition-id="s" data-no-timeline data-duration="{seconds}" data-width="360" data-height="640"><audio id="a" {tag} {fx} {more}></audio>', encoding='utf-8')
        mp4, job, _ = await film(call, folder=str(base), name=name); return loud(mp4), job['notes']
    at, _ = await made('loop', 'src="beep.wav" loop'); on = [at(k / 2 + .05, k / 2 + .2) for k in range(6)]; off = [at(k / 2 + .3, k / 2 + .45) for k in range(6)]
    assert min(on) > .05 and max(off) < .002, ('loop', on, off)
    at, _ = await made('echo', 'src="beep.wav"', [{'type': 'delay', 'id': 'd', 'params': {'time': 1000, 'feedback': .5, 'mix': .5}}]); a = [at(k + .05, k + .2) for k in range(3)]; assert abs(a[1] / a[0] - 1) < .1 and abs(a[2] / a[1] - .5) < .05, ('delay', a)
    at, _ = await made('room', 'src="beep.wav"', [{'type': 'reverb', 'id': 'r', 'params': {'size': .8}}]); a = at(.05, .2), at(.5, .7), at(1.5, 1.7); assert a[0] > a[1] > 2 * a[2] > 1e-5, ('reverb', a)
    at, notes = await made('sweep', 'src="low.wav"', [{'type': 'highpass', 'id': 'h', 'params': {'frequency': 20}}], """data-automation='{"version":1,"lanes":[{"target":"fx.h.frequency","points":[{"t":1,"v":20},{"t":2,"v":4000}]}]}'"""); a = at(.2, .9), at(2.3, 2.9); assert a[0] > 50 * a[1] and not notes, ('a moving filter', a, notes)
    everything = [{'type': t, 'id': t, 'params': {}} for t in ('gain', 'highpass', 'lowpass', 'peaking', 'lowshelf', 'highshelf', 'compressor', 'limiter', 'truepeak', 'gate', 'saturate', 'bitcrush', 'delay', 'chorus', 'phaser', 'reverb')] + [{'type': 'pitchshift', 'id': 'p', 'params': {'semitones': 5}}]
    at, notes = await made('all', 'src="low.wav"', everything); assert at(1, 2.5) > .001 and not notes, ('all effects at once', at(1, 2.5), notes)
    print('sound: a loop without gaps, echo and room as loud as they should be, a filter that moves, all 17 effects together')

async def glass(call):
    """The copied page of a browser that cannot be photographed (a hosted Studio) against Chrome's own picture of the same page."""
    from playwright.async_api import async_playwright
    import studio_html, os
    project, _ = studio_html.Project(GLASS).convert(None, 'glass', 1, W, H)
    async with async_playwright() as play:
        b = await play.chromium.launch(channel='chrome'); real = await b.new_page(viewport=dict(width=W, height=H)); await real.set_content('<!doctype html><style>html,body{height:100%}</style>' + GLASS); want = await real.screenshot()
        base = os.environ.get('STUDIO_URL', 'http://127.0.0.1:8770'); p = await b.new_page(); held = Path(os.environ.get('DOOM_STUDIO_DATA') or ROOT) / '.studio-agent-key'
        if held.is_file(): # signed in as an agent, as check-login.cjs does it
            key = held.read_text('ascii').strip(); await p.context.add_cookies([dict(name='doom_studio_' + base.rsplit(':', 1)[1], value=key, url=base)]); await p.add_init_script(f"if(window===window.top)localStorage.setItem('doom_auth_token',{json.dumps(key)})")
        await p.goto(base + '/video.html'); await p.wait_for_function('window.DoomVideo?.kit')
        data = await p.evaluate("""async project => { DoomVideo.kit.loadProject(project); const c = document.createElement('canvas'), f = await DoomCompositions.frame(DoomVideo.project.clips[0], 0, { fps: 30, duration: 1 }); c.width = f.bitmap.width; c.height = f.bitmap.height; c.getContext('2d').drawImage(f.bitmap, 0, 0); return c.toDataURL() }""", project); await b.close()
    from PIL import Image; import base64, io
    a, c = (np.asarray(Image.open(io.BytesIO(x)).convert('RGB')).astype(int) for x in (want, base64.b64decode(data.split(',')[1])))
    far = np.abs(a - c).max(2); Image.fromarray(np.hstack([a, c]).astype(np.uint8)).save(out / 'glass.png')
    assert far.mean() < 2 and (far > 24).mean() < .01, ('glass differs', far.mean(), (far > 24).mean())
    print(f'glass in the copied page: as Chrome draws it (mean difference {far.mean():.2f} of 255)')

async def rules(call):
    async def no(tool, args, words):
        r = await call(tool, args); said = r.content[0].text; assert r.is_error and words in said, said
    await no('render_html', {'html': '<p>hi</p>'}, 'how long'); await no('render_html', {}, 'Give html'); await no('render_html', {'folder': str(out / 'none')}, 'no folder')
    got = json.loads((await call('check_html', {'html': '<body style="background:#fff"><p style="position:absolute;left:200px;top:20px;font:60px Inter;white-space:nowrap">far too long a line</p>', 'seconds': 2, 'width': W, 'height': H})).content[0].text)
    assert got['findings'], got
    bad = json.loads((await call('render_html', {'html': '<body><script>throw Error("oops here")</script>', 'seconds': 1, 'width': W, 'height': H})).content[0].text)
    while bad['status'] in ('waiting', 'running'): await asyncio.sleep(.5); bad = json.loads((await call('video_render_status', {'render_id': bad['id']})).content[0].text)
    assert bad['status'] == 'error' and 'oops here' in bad['error'], bad
    print('mistakes are named: no length, nothing given, no folder, words off the picture, code that fails')

async def main():
    import os
    async with stdio_client(StdioServerParameters(command=sys.executable, args=[str(ROOT / 'studio_mcp.py')], env=dict(os.environ))) as (r, w):
        async with ClientSession(r, w) as s:
            await s.initialize()
            for name, test in (('marked', marked), ('plain', plain), ('rules', rules), ('shared', shared), ('web', web), ('timers', timers), ('framed', framed), ('sound', sound), ('glass', glass)):
                if which in ('all', name): await test(s.call_tool)
    print('HTML render checks passed.')
asyncio.run(main())
