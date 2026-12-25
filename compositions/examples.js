/* Example compositions offered in the video editor's 3D panel. The code of each is compositions/<id>.js;
 * what is here becomes the clip, so everything stays editable in the project afterwards. */
window.DoomCompositionExamples = [
  {"id":"walker","name":"Walking figure","deps":["three","gsap"],"capture":"canvas","duration":7,"track":"v1","seed":7},
  {"id":"kinetic-type","name":"Kinetic type","deps":["gsap"],"capture":"canvas","duration":4.5,"track":"o1"},
  {"id":"animated-glb","name":"Animated GLB","deps":["three"],"capture":"canvas","duration":5,"track":"v1"},
  {"id":"blank","name":"Canvas","deps":[],"capture":"canvas","duration":5,"track":"o1"},
  {"id":"glass-orb","name":"Glass orb","deps":["three"],"capture":"canvas","duration":6,"track":"v1"},
  {"id":"kinetic-captions","name":"Kinetic captions","deps":[],"capture":"canvas","duration":6,"track":"o3"},
  {"id": "page", "name": "HTML page", "duration": 5, "track": "v1", "capture": "dom", "deps": ["gsap"], "html": "<main><p id=\"kicker\">HTML + CSS</p><h1><span>Write a page.</span><span>Get a video.</span></h1><div id=\"bar\"></div></main>", "css": "body{background:#f4efe6;color:#14213d;font-family:Inter,sans-serif}main{position:absolute;inset:0;padding:0 90px;display:flex;flex-direction:column;justify-content:center}#kicker{font-size:44px;font-weight:700;color:#c2410c;margin:0 0 24px}h1{font-size:132px;line-height:1.04;letter-spacing:-.03em;font-weight:900;margin:0}h1 span{display:block}#bar{height:18px;width:100%;background:#c2410c;margin-top:56px;transform-origin:0 50%}"}
];
