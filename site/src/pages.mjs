// The words of the site. Every page is plain HTML before any script runs, so people, search engines and AI crawlers read the same thing.
export const MAKER = { name: 'Sayantan Chakraborty', email: 'sayantanisback28@gmail.com', github: 'https://github.com/Sayantan-git-commits' };
export const GIT = 'https://github.com/Sayantan-git-commits/doom-studios', UPDATED = '2027-01-01', UPDATED_WORDS = '1 January 2027';
const code = s => `<div class="code"><pre><code>${s.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;')}</code></pre></div>`;

const AGENT = first => JSON.stringify({ [first]: { 'doom-studios': { command: 'python', args: ['C:\\doom-studios\\studio_mcp.py'] } } }, null, 2);

export const KINDS = [['transition', 'Transitions'], ['caption', 'Captions'], ['typography text title-card', 'Moving text'], ['data chart statistics', 'Charts'], ['3d webgl three', '3D'], ['shader background gradient texture', 'Backgrounds'], ['camera', 'Camera'], ['lower-third podcast interview', 'Name bars'], ['social chat', 'Social'], ['logo', 'Logos'], ['product-demo mock-ui cursor ui-props', 'Product demo'], ['code developer', 'Code'], ['map', 'Maps']];

const faq = [
  ['What does Doom Studios cost?', `There is nothing to buy. The code is on GitHub and runs on your own computer. A few extras, such as generated pictures, use outside services that need their own key and may charge for it.`],
  ['Can I use and change the code?', `Yes. The code of Doom Studios is under the <a href="${GIT}/blob/main/LICENSE">MIT licence</a>: use it, change it and share it, also at work, as long as the licence text stays with it. Scenes, fonts and libraries by other people <a href="${GIT}/blob/main/THIRD-PARTY.md">keep their own licences</a>.`],
  ['Which computers does it run on?', `Windows and Linux. You need Python 3.11 or newer, Node.js 20 or newer, and FFmpeg. macOS has not been tested.`],
  ['Do my files leave my computer?', `Projects, media and exports stay in a folder on your computer. Background removal, captions and voices also run there. Searching stock photos or music, and generating pictures, asks an outside service when you use it.`],
  ['Can it turn a web page into a video?', `Yes. Doom Studios draws every frame of a page with Chrome and saves an MP4, so CSS, GSAP, three.js, canvas, SVG and Lottie look as they do in the browser. See <a href="/html-to-mp4">HTML to MP4</a>.`],
  ['Can an AI agent use it?', `Yes. Claude, Codex, Cursor, Gemini CLI, GitHub Copilot and any other agent that can start a local MCP server get 83 tools, from finding a template to rendering the film. See <a href="/agents">how to connect yours</a>.`],
  ['Who is Doom?', `An original character made for this studio: a black faceted mask, a rewind mark and a play mark for eyes, and a film clapper for a crown. He is one 3D object, drawn live on this page.`],
  ['Who makes Doom Studios?', `${MAKER.name}. Write to <a href="mailto:${MAKER.email}">${MAKER.email}</a>, or find the code on <a href="${MAKER.github}">GitHub</a>.`]
];

const findings = [
  ['0.0 s', 'The film opens on an empty picture for 0.8 s. The first picture is also the thumbnail.', 'Close the gap, or start the next clip sooner.'],
  ['4.2 s', '“Doors open at eight” is gone before it can be read: 4 words in 0.8 s.', 'Keep it for 1.5 s.'],
  ['9.0 s', 'Nothing moves from 9.0 s to 13.5 s.', 'Add a slow camera move, or cut sooner.'],
  ['11.4 s', '7 of 9 cuts miss the beat of the music.', 'Cut tab: Move the cuts to the beat.']
];

export const pages = count => [
  { path: '/', file: 'index.html', name: 'Home', title: 'Doom Studios: make posts, 3D and films in one studio', description: 'Doom Studios is a studio in your browser for posters, 3D objects and videos. It runs on your own computer, turns HTML into MP4, and works with AI agents over MCP.', home: true,
    body: a => `
<section class="hero" id="start" data-clip="Start">
  <div class="hero-words">
    <h1>Posts, 3D and films from one studio</h1>
    <p class="lead">Doom Studios opens in your browser and runs on your own computer. Design a poster, turn it in 3D, cut a film, export the MP4.</p>
    <p class="actions"><a class="cta" href="${GIT}">Get the code on GitHub</a> <button class="cta quiet" type="button" data-play>Play the tour</button></p>
    <p class="hint">Doom’s eyes work too. One plays this page, one rewinds it.</p>
  </div>
  <div class="hero-doom"><img src="${a('doom.webp')}" width="900" height="872" alt="Doom, the studio's mascot: a black faceted mask with a rewind and a play mark for eyes, and a film clapper for a crown" fetchpriority="high"><canvas data-view="hero" aria-hidden="true"></canvas></div>
</section>
<div class="slate" aria-hidden="true"><i class="slate-top"></i><i class="slate-low"></i></div>

<section class="ink film" id="scenes" data-clip="Scenes">
  <div class="wrap split">
    <h2>${count} scenes, ready to change</h2>
    <p class="lead">Charts that race, titles that land, maps, transitions, captions and 3D. Pick one, click a word, write your own.</p>
  </div>
  <canvas class="reel" data-view="film" role="img" aria-label="Two lengths of film winding through space. Each frame is one of the ready scenes."></canvas>
  <div class="wrap split made">
    <figure><video controls playsinline preload="none" width="960" height="540" poster="${a('made-in-doom.webp')}" src="${a('made-in-doom.mp4')}" aria-label="A 20 second film made of ten ready scenes, without sound"></video><figcaption>Ten of them in a row: 20 seconds, cut and exported in Doom Studios.</figcaption></figure>
    <div><p>Each scene is a small program, not a clip of video. It stays sharp at any size, and its words, colours, numbers and pictures are yours to replace.</p><p><a class="cta amber" href="/scenes">Browse all ${count} scenes</a></p></div>
  </div>
</section>

<section class="bone" id="what" data-clip="What it is">
  <div class="wrap answer">
    <h2>What is Doom Studios?</h2>
    <div>
      <p class="lead">Doom Studios is a design and video studio that you run yourself. It makes social posts, 3D objects and films in one place, in the browser, with your files kept on your own computer.</p>
      <p>You can start from a template, a ready scene, a photo or a page of HTML. Everything you make stays editable: a poster is a stack of layers, a film is a timeline of clips, and a scene is code whose parts you can click.</p>
      <dl class="facts">
        <div><dt>Posters</dt><dd>1,180 templates, charts, 3D objects, background removal. Saves PNG, JPG, PDF and SVG.</dd></div>
        <div><dt>Films</dt><dd>Timeline, transitions, captions, voices, music and 1,436 text designs. Saves MP4, up to 4K.</dd></div>
        <div><dt>Code</dt><dd>HTML, GSAP, canvas and three.js become film, frame by frame.</dd></div>
        <div><dt>Agents</dt><dd>83 tools over MCP, so an AI assistant can do the same work.</dd></div>
      </dl>
    </div>
  </div>
</section>

<section class="coat" id="posters" data-clip="Posters">
  <div class="wrap posters">
    <div class="poster-words">
      <h2>A poster you can take apart</h2>
      <p class="lead">Nothing is flattened. Move the words without touching the picture, or turn the 3D object and leave the rest alone.</p>
      <ul class="layers" aria-label="Layers of this poster">
        <li><button type="button" data-layer="ribbon" aria-pressed="false">Ribbon <span>Date and time</span></button></li>
        <li><button type="button" data-layer="words" aria-pressed="false">Words <span>Headline and place</span></button></li>
        <li><button type="button" data-layer="object" aria-pressed="false">3D object <span>Turn it, light it</span></button></li>
        <li><button type="button" data-layer="shape" aria-pressed="false">Shape <span>One circle</span></button></li>
        <li><button type="button" data-layer="background" aria-pressed="false">Background <span>Made fresh for each post</span></button></li>
      </ul>
    </div>
    <canvas class="poster" data-view="poster" data-layer="" role="img" aria-label="A film night poster in 3D. Its five layers move apart as you scroll."></canvas>
  </div>
</section>

<section class="ink" id="motion" data-clip="Motion">
  <div class="wrap">
    <div class="split"><h2>Draw the speed, not the numbers</h2><p class="lead">Pull the two handles. The mark moves the way you draw it. The Motion panel in the studio has the same graph for every layer, with keyframes beside it.</p></div>
    <div class="graph">
      <svg viewBox="-20 -60 440 420" role="group" aria-label="Speed graph"><path class="grid" d="M0 0H400M0 75H400M0 150H400M0 225H400M0 300H400M0 0V300M100 0V300M200 0V300M300 0V300M400 0V300"/><path class="arm" data-arm="1"/><path class="arm" data-arm="2"/><path class="curve"/><circle class="now" r="7"/>
        <circle class="grip" data-grip="1" r="15" tabindex="0" role="slider" aria-label="Start handle" aria-valuemin="0" aria-valuemax="100" aria-valuenow="20"/><circle class="grip" data-grip="2" r="15" tabindex="0" role="slider" aria-label="End handle" aria-valuemin="0" aria-valuemax="100" aria-valuenow="30"/></svg>
      <div class="track"><div class="ghosts" aria-hidden="true"></div><img class="runner" src="${a('mark.webp')}" width="160" height="195" alt=""><div class="ways"><button type="button" data-ease=".2,.9,.3,1">Soft stop</button><button type="button" data-ease=".7,0,.2,1">Slow, fast, slow</button><button type="button" data-ease=".3,1.5,.5,1">Overshoot</button><button type="button" data-ease="0,0,1,1">Even</button></div></div>
    </div>
    <figure class="screen"><img src="${a('editor-1100.webp')}" srcset="${a('editor-1100.webp')} 1100w, ${a('editor-2000.webp')} 2000w" sizes="(max-width: 1240px) 94vw, 1180px" width="2000" height="1250" loading="lazy" alt="The video editor of Doom Studios: ready scenes on the left, a bar chart scene in the preview with its colours on the right, and ten clips on the timeline"><figcaption>The video editor with a chart scene selected. Click a bar, a word or a colour to change it.</figcaption></figure>
  </div>
</section>

<section class="bone" id="html" data-clip="HTML to MP4">
  <div class="wrap split"><h2>A page goes in, a film comes out</h2><div><p class="lead">Give Doom a web page or your own HTML. Chrome draws it one frame at a time, so nothing is skipped, however heavy the page is.</p><p><a href="/html-to-mp4">How HTML to MP4 works</a></p></div></div>
  <canvas class="frames" data-view="frames" role="img" aria-label="A page of code on the left turns into ten film frames of a closing clapper on the right."></canvas>
</section>

<section class="amber check" id="check" data-clip="Film check">
  <div class="wrap posters">
    <div>
      <h2>Doom watches it before anyone else</h2>
      <p class="lead">Check film goes through every second and tells you what to fix, and how.</p>
      <ol class="findings">${findings.map(([t, s, f], i) => `<li><button type="button" data-finding="${i}" aria-pressed="${i === 0}"><time>${t}</time><span>${s}<em>${f}</em></span></button></li>`).join('')}</ol>
    </div>
    <div class="watcher"><canvas data-view="watcher" data-finding="0" aria-hidden="true"></canvas></div>
  </div>
</section>

<section class="ink" id="agents" data-clip="AI agents">
  <div class="wrap split">
    <div><h2>Ask your AI for a film</h2><p class="lead">It works with Claude, Codex, Cursor, Gemini CLI, GitHub Copilot and any other agent that can use a local MCP server. Say what you want. What it makes opens in the editor, and you can carry on by hand.</p><p>For Claude Code, this one command connects it:</p>${code(`claude mcp add doom-studios --scope user -- python "C:\\doom-studios\\studio_mcp.py"`)}<p><a class="cta amber" href="/agents">Connect your agent</a></p></div>
    <ol class="talk">
      <li class="you">Make a 20 second film about our three best months. Use the sales table, keep it calm.</li>
      <li><b>find_scenes</b> “bar chart race”, “calm title”</li>
      <li><b>use_scene</b> Bar Chart Race</li>
      <li><b>edit_scene</b> Your numbers, your colours</li>
      <li><b>check_video</b> One finding: the title is gone too soon</li>
      <li><b>edit_scene</b> Title stays 1.2 s longer</li>
      <li><b>render_video</b> best-months.mp4, 20 s</li>
    </ol>
  </div>
</section>

<section class="bone" id="setup" data-clip="Set up">
  <div class="wrap answer">
    <h2>How do I set it up?</h2>
    <div><ol class="steps">
      <li><h3>Get the code</h3>${code(`git clone ${GIT}.git\ncd doom-studios`)}</li>
      <li><h3>Install what it needs</h3>${code(`pip install -r requirements-studio.txt\npython -m playwright install chromium\nnpm ci`)}</li>
      <li><h3>Start it</h3>${code(`python studio_server.py`)}<p>Open <code>http://127.0.0.1:8770</code>. The first account you make is the owner.</p></li>
    </ol><p><a href="/setup">The full set-up guide, with voices and captions</a></p></div>
  </div>
</section>

<section class="sand" id="use" data-clip="Use it">
  <div class="wrap answer">
    <h2>How do I make my first film?</h2>
    <div><ol class="steps">
      <li><h3>Add a scene</h3><p>Open Video, then Scenes. Pick one and it lands on the timeline.</p></li>
      <li><h3>Make it yours</h3><p>Click a word, a colour or a picture in the preview and change it on the right.</p></li>
      <li><h3>Check it and export</h3><p>Press Check film, fix what it finds, then press Export MP4.</p></li>
    </ol><p><a href="/guide">The full guide, for posters, films and HTML</a></p></div>
  </div>
</section>

<section class="sand" id="questions" data-clip="Questions">
  <div class="wrap answer"><h2>Questions</h2><div class="faq">${faq.map(([q, t]) => `<h3>${q}</h3><p>${t}</p>`).join('')}</div></div>
</section>` },

  { path: '/setup', file: 'setup.html', name: 'Set up', title: 'Set up Doom Studios on Windows or Linux', description: 'Install Doom Studios in five steps: get the code, install Python and Node packages, fetch the voices and captions, start the studio and make the first account.',
    body: () => `
<section class="top amber"><div class="wrap"><h1>Set up Doom Studios</h1><p class="lead">You need Python 3.11 or newer, Node.js 20 or newer, and FFmpeg. The voice and caption models are large, so the first set-up needs a good connection and some patience.</p></div></section>
<section class="bone"><div class="wrap answer"><h2>Five steps</h2><div><ol class="steps">
<li><h3>Get the code</h3>${code(`git clone ${GIT}.git\ncd doom-studios`)}</li>
<li><h3>Install the packages</h3>${code(`pip install -r requirements-studio.txt\npython -m playwright install chromium\nnpm ci`)}</li>
<li><h3>Fetch the voices and captions</h3>${code(`python fetch_models.py --captions --voices`)}<p>Leave out <code>--voices</code> or <code>--captions</code> if you don't need them. Everything else still works.</p></li>
<li><h3>Start the studio</h3>${code(`python studio_server.py`)}<p>On Windows you can double-click <b>Start Doom Studios.bat</b> from now on.</p></li>
<li><h3>Make the first account</h3><p>Open <code>http://127.0.0.1:8770</code> and sign up. The first account is the owner. After that, sign-ups are closed.</p></li>
</ol><p>Next: <a href="/guide">how to use it</a>, or <a href="/agents">let your AI agent use it</a>.</p></div></div></section>
<section class="sand"><div class="wrap answer"><h2>If it does not start</h2><div><h3>“ffmpeg” or “node” is not found</h3><p>Both have to be on your PATH. Type <code>ffmpeg -version</code> and <code>node -v</code> in a new terminal. If one of them fails, install it again and let the installer change the PATH.</p><h3>The page does not open</h3><p>The studio uses port 8770. If another program has it, set <code>DOOM_STUDIO_PORT</code> to a free port and start the studio again.</p></div></div></section>
<section class="bone"><div class="wrap answer"><h2>Can it run on a server?</h2><div><p class="lead">Yes. There is a Dockerfile for Intel and ARM servers, with https in front of it.</p><p>A studio that others can reach needs an admin password before it will start. Films are still exported by the computer that has the studio open. The <a href="${GIT}/blob/main/DEPLOY.md">server guide</a> lists every setting.</p></div></div></section>` },

  { path: '/guide', file: 'guide.html', name: 'How to use', title: 'How to use Doom Studios: posters, films and HTML', description: 'Step-by-step guide to Doom Studios: design a poster, build a film from ready scenes, add a voice and captions, draw motion, turn HTML into MP4 and export.',
    body: () => `
<section class="top amber"><div class="wrap"><h1>How to use Doom Studios</h1><p class="lead">The studio has two rooms, Poster and Video. The switch is at the top left. In both, the tools are on the left, your work is in the middle, and the settings of whatever you click are on the right.</p>
<nav class="kinds" aria-label="On this page"><a href="#poster">Make a poster</a><a href="#film">Make a film</a><a href="#voice">Voice and captions</a><a href="#motion">Move things</a><a href="#html">HTML to MP4</a><a href="#keys">Keys</a></nav></div></section>
<section class="bone" id="poster"><div class="wrap answer"><h2>How do I make a poster?</h2><div><ol class="steps">
<li><h3>Start</h3><p>Open Poster, then Templates, and press Use this template. Or begin with a blank poster.</p></li>
<li><h3>Write your words</h3><p>Click a text on the poster and type your own.</p></li>
<li><h3>Add things</h3><p>Add holds text, shapes, pictures, stickers and 3D objects. Charts draws your numbers. Backdrop changes what is behind it all.</p></li>
<li><h3>Put it in order</h3><p>Layers shows what is in front and what is behind. Drag a layer to move it, or hide it.</p></li>
<li><h3>Save the picture</h3><p>Press Export PNG. The other exports make SVG, JPG and PDF.</p></li>
</ol></div></div></section>
<section class="sand" id="film"><div class="wrap answer"><h2>How do I make a film?</h2><div><ol class="steps">
<li><h3>Choose the shape</h3><p>Open Video. Templates has whole reels to start from, in 9:16, 4:5, 1:1 and 16:9.</p></li>
<li><h3>Add scenes and your own files</h3><p>Scenes has the <a href="/scenes">ready scenes</a>. Media takes your videos, pictures, music and 3D models. Everything lands on the timeline below.</p></li>
<li><h3>Change a scene</h3><p>Select its clip, then click a word, a colour, a bar or a picture in the preview. Its settings open on the right.</p></li>
<li><h3>Cut</h3><p>Drag the ends of a clip to make it shorter. Put the line where you want a cut and press Split. Close gaps pulls the clips together.</p></li>
<li><h3>Add music</h3><p>Music searches for a track, or writes a new one. Cut has a tool that moves your cuts to the beat.</p></li>
<li><h3>Check and export</h3><p>Press Check film and mend what it finds. Then press Export MP4 and keep the page open until the film is ready. Finished films are under Exports.</p></li>
</ol></div></div></section>
<section class="bone" id="voice"><div class="wrap answer"><h2>How do I add a voice and captions?</h2><div><ol class="steps">
<li><h3>Write what it should say</h3><p>Open Voice, pick a voice and a feeling, and press Listen.</p></li>
<li><h3>Put it in the film</h3><p>Tick Write captions too and press Add to the timeline. The captions follow every word.</p></li>
<li><h3>Use speech you recorded</h3><p>Write captions, in Cut, listens to your clip and writes them for you.</p></li>
<li><h3>Cut by reading</h3><p>Words shows your speech as text. Select words and press Cut these words, and that part of the film goes too. Remove um and repeats does it for the whole clip.</p></li>
</ol></div></div></section>
<section class="sand" id="motion"><div class="wrap answer"><h2>How do I make things move?</h2><div><p class="lead">Select a layer and open Motion above the timeline.</p><p>Move the line to a moment, change the layer's place, size, turn or visibility, and a keyframe is made. Move the line and change it again. The layer travels from one to the other.</p><p>The speed graph sets how it travels. Pull its handles for a soft start, a hard stop or a bounce.</p></div></div></section>
<section class="bone" id="html"><div class="wrap answer"><h2>How do I turn HTML into an MP4?</h2><div><p class="lead">In Video, open 3D, press Open an HTML folder and choose a folder that has an <code>index.html</code>. It becomes one clip. Press Export MP4.</p><p><a href="/html-to-mp4">What a page needs, and what works on it</a></p></div></div></section>
<section class="sand" id="keys"><div class="wrap answer"><h2>Keys in the video editor</h2><div class="scroll"><table><thead><tr><th scope="col">Key</th><th scope="col">What it does</th></tr></thead><tbody>
<tr><td><kbd>Space</kbd></td><td>Play and pause</td></tr><tr><td><kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd></td><td>Play backwards, stop, play forwards</td></tr><tr><td><kbd>S</kbd></td><td>Split the clip at the line</td></tr><tr><td><kbd>Left</kbd> <kbd>Right</kbd></td><td>One frame back or on. With Shift, one second.</td></tr><tr><td><kbd>Ctrl D</kbd></td><td>Duplicate the clip</td></tr><tr><td><kbd>Ctrl Shift V</kbd></td><td>Paste only the look of a copied clip</td></tr><tr><td><kbd>Ctrl Z</kbd></td><td>Undo. With Shift, redo.</td></tr><tr><td><kbd>F</kbd></td><td>Full screen</td></tr>
</tbody></table></div></div></section>
<section class="bone"><div class="wrap answer"><h2>Would you rather ask?</h2><div><p class="lead">Claude, Codex, Cursor and other AI agents can do this work for you, in the same studio.</p><p><a class="cta" href="/agents">Use it with an AI agent</a></p></div></div></section>` },

  { path: '/agents', file: 'agents.html', name: 'Use with AI', title: 'Use Doom Studios with Claude, Codex, Cursor and more', description: 'Connect Claude, Codex, Cursor, Gemini CLI or GitHub Copilot to Doom Studios over MCP. Then ask your AI agent for posters, films and MP4 files on your computer.',
    body: () => `
<section class="top amber"><div class="wrap"><h1>Use it with Claude and other AI agents</h1><p class="lead">Doom Studios has an MCP server with 83 tools. It works with any agent that can start a local MCP server: Claude, Codex, Cursor, Gemini CLI, GitHub Copilot and others. Connect it once, and your agent can design posters, build films, look at its own work and export the file.</p>
<nav class="kinds" aria-label="On this page"><a href="#claude-code">Claude Code</a><a href="#claude-desktop">Claude Desktop</a><a href="#codex">Codex</a><a href="#cursor">Cursor</a><a href="#gemini">Gemini CLI</a><a href="#copilot">GitHub Copilot</a><a href="#any">Any other agent</a><a href="#ask">What to ask</a></nav></div></section>
<section class="bone" id="claude-code"><div class="wrap answer"><h2>How do I connect Claude Code?</h2><div><ol class="steps">
<li><h3>Set up the studio first</h3><p>Follow the <a href="/setup">set-up guide</a>. It also installs what the MCP server needs.</p></li>
<li><h3>Add the server to Claude Code</h3>${code(`claude mcp add doom-studios --scope user -- python "C:\\doom-studios\\studio_mcp.py"`)}<p>Put the path of your own folder there. <code>--scope user</code> makes the tools available in every project. On Linux, write <code>python3</code> and a path such as <code>/home/you/doom-studios/studio_mcp.py</code>.</p></li>
<li><h3>Start the studio</h3>${code(`python studio_server.py`)}<p>Posters work without it. Films need it, because the studio draws them. Keep this window open.</p></li>
<li><h3>Check the connection</h3><p>Start Claude Code again and type <code>/mcp</code>. You should see doom-studios as connected. Then write:</p>${code(`Use doom-studios and run studio_health.`)}</li>
</ol></div></div></section>
<section class="sand" id="claude-desktop"><div class="wrap answer"><h2>How do I connect Claude Desktop?</h2><div><p class="lead">Open Settings, then Developer, and press Edit Config. Add this to the file that opens, save it, and start Claude Desktop again.</p>${code(`{
  "mcpServers": {
    "doom-studios": {
      "command": "python",
      "args": ["C:\\\\doom-studios\\\\studio_mcp.py"]
    }
  }
}`)}<p>Use your own folder, and write every backslash twice. If the file already has other servers, add only the <code>doom-studios</code> part beside them.</p><p>Claude in the browser cannot reach a program on your computer, so this works in Claude Code and Claude Desktop.</p></div></div></section>
<section class="bone" id="others"><div class="wrap answer"><h2>How do I connect Codex, Cursor or another agent?</h2><div><p class="lead">Every agent needs the same two things: the command <code>python</code>, and the path of <code>studio_mcp.py</code> in your folder. Only the place where you write them differs.</p>
<h3 id="codex">Codex</h3><p>Run this once, then start Codex again.</p>${code(`codex mcp add doom-studios -- python "C:\\doom-studios\\studio_mcp.py"`)}
<h3 id="cursor">Cursor</h3><p>Open the file <code>.cursor/mcp.json</code> in your home folder, or make it, and add this. Then start Cursor again.</p>${code(AGENT('mcpServers'))}
<h3 id="gemini">Gemini CLI</h3><p>Put the same text as for Cursor in <code>.gemini/settings.json</code> in your home folder. Then start Gemini CLI again.</p>
<h3 id="copilot">GitHub Copilot in VS Code</h3><p>Make the file <code>.vscode/mcp.json</code> in your project. Its first word is different. Then use Copilot in agent mode.</p>${code(AGENT('servers'))}
<h3 id="any">Any other agent</h3><p>Look for “MCP servers” in its settings and add a local server, sometimes called stdio, with the same command and path. An agent that only runs in the browser cannot reach a program on your computer.</p></div></div></section>
<section class="sand" id="ask"><div class="wrap answer"><h2>What can I ask for?</h2><div><p class="lead">Say what it is for, how long or how large it is, and the exact words and numbers. The agent picks the tools.</p>
<ul class="asks">
<li><h3>A film from ready scenes</h3><p>“Use doom-studios. Make a 20 second upright film about our three best months: March 120, June 180, October 240. Start with a title, then a bar chart race, then our web address. Check it before you render.”</p></li>
<li><h3>A poster</h3><p>“Use doom-studios. Design a square poster for a film night on Friday at 8 pm at the old cinema. Put a 3D clapper on it and show me a preview before you save the draft.”</p></li>
<li><h3>HTML to MP4</h3><p>“Use doom-studios. Turn the page in C:\\work\\intro into a 10 second MP4, 1080 by 1920. Show me three moments first.”</p></li>
<li><h3>A change to something it made</h3><p>“Make the title stay one second longer, change the bars to orange, and render it again.”</p></li>
</ul></div></div></section>
<section class="bone"><div class="wrap answer"><h2>Where do I find what the agent made?</h2><div><div class="scroll"><table><thead><tr><th scope="col">What</th><th scope="col">Where it is</th></tr></thead><tbody>
<tr><td>Posters</td><td>In Poster, under Posts, in “Made by AI agents”. The files are in the <code>mcp-output</code> folder.</td></tr>
<tr><td>Films</td><td>In Video, under Exports. Open one to change its clips.</td></tr>
</tbody></table></div><p>Everything is a draft. Nothing is posted to a social account.</p></div></div></section>
<section class="sand"><div class="wrap answer"><h2>Which tools does the agent get?</h2><div class="scroll"><table><thead><tr><th scope="col">Work</th><th scope="col">Tools</th></tr></thead><tbody>
<tr><td>Design a poster</td><td><code>list_post_templates</code>, <code>edit_post</code>, <code>preview_post</code>, <code>export_post</code></td></tr>
<tr><td>Draw a chart</td><td><code>create_plot</code>, <code>create_post_chart</code>, <code>create_post_table</code></td></tr>
<tr><td>Make a 3D object</td><td><code>create_3d_object</code>, <code>create_3d_model</code>, <code>import_3d_model</code></td></tr>
<tr><td>Build a film from scenes</td><td><code>find_scenes</code>, <code>use_scene</code>, <code>scene_parts</code>, <code>edit_scene</code></td></tr>
<tr><td>Add sound</td><td><code>speak_text</code>, <code>search_music</code>, <code>use_music</code>, <code>make_music</code></td></tr>
<tr><td>Turn HTML into a film</td><td><code>preview_html</code>, <code>check_html</code>, <code>render_html</code></td></tr>
<tr><td>Check and export</td><td><code>preview_video</code>, <code>check_video</code>, <code>render_video</code></td></tr>
</tbody></table></div></div></section>
<section class="bone"><div class="wrap answer"><h2>If it does not connect</h2><div>
<h3>The server is shown as failed</h3><p>The agent may be starting a different Python from the one you installed the packages with. Type <code>where python</code> (Linux: <code>which python3</code>) and use that full path instead of <code>python</code>.</p>
<h3>“No Studio answers”</h3><p>The studio is not running. Start it with <code>python studio_server.py</code> and ask again.</p>
<h3>The agent uses other tools instead</h3><p>Begin your message with “Use doom-studios”.</p></div></div></section>
<section class="sand"><div class="wrap answer"><h2>Is there a list of every tool?</h2><div><p class="lead">Yes. The <a href="${GIT}/blob/main/MCP.md">tool guide on GitHub</a> describes all of them.</p></div></div></section>` },

  { path: '/scenes', file: 'scenes.html', name: 'Scenes', title: `${count} ready animated scenes for video | Doom Studios`, description: `Browse ${count} animated scenes in Doom Studios: charts, captions, titles, transitions, maps, 3D and backgrounds. Every word, colour and number in them can be changed.`, scenes: true,
    body: (a, x) => `
<section class="top amber"><div class="wrap"><h1>${count} ready scenes</h1><p class="lead">A scene is a short animation that is already built: a chart, a caption, a title, a transition. Add one to your film, click what you want to change, and write your own.</p></div></section>
<section class="bone"><div class="wrap"><form class="find" role="search"><label for="find">Find a scene</label><input id="find" type="search" placeholder="chart, captions, map" autocomplete="off"><p class="found" aria-live="polite">${count} scenes</p></form>
<nav class="kinds" aria-label="Kinds of scene">${x.groups.map(g => `<a href="#${g.id}">${g.name} <span>${g.list.length}</span></a>`).join('')}</nav>
${x.groups.map(g => `<section class="kind" id="${g.id}"><h2>${g.name}</h2><ul class="cards">${g.list.map(s => `<li>${s.picture ? `<img src="${s.picture}" width="480" height="270" loading="lazy" decoding="async" alt="">` : '<span class="bare" aria-hidden="true"></span>'}<h3>${s.title}</h3><p>${s.about}</p></li>`).join('')}</ul></section>`).join('\n')}
<p class="note">The scenes come from an open library under the Apache 2.0 licence. The <a href="${GIT}/blob/main/scenes/NOTICE">notice in the code</a> names their makers. Product names and app designs shown in some of them belong to their owners.</p></div></section>` },

  { path: '/html-to-mp4', file: 'html-to-mp4.html', name: 'HTML to MP4', title: 'HTML to MP4: turn a web page into a video | Doom Studios', description: 'Turn HTML, CSS, GSAP, three.js or canvas into an MP4 on your own computer. Doom Studios draws every frame in Chrome, mixes the sound and never drops a frame.',
    body: () => `
<section class="top amber"><div class="wrap"><h1>Turn HTML into an MP4</h1><p class="lead">Doom Studios converts a web page to a video by stopping the page's clock, drawing one frame in Chrome, and moving the clock on. The film is exact, even when a frame takes a second to draw.</p></div></section>
<section class="bone"><div class="wrap answer"><h2>How is it different from recording the screen?</h2><div><p class="lead">A screen recorder films whatever the computer manages to show. When the page is heavy, frames go missing.</p><p>Doom Studios controls time instead. Animations, timers and sound all follow the film's clock, and every frame is drawn in full before the next one starts. The same page gives the same film each time.</p></div></div></section>
<section class="sand"><div class="wrap answer"><h2>A page that is a film</h2><div><p>Say how long it is and how large. Put a paused GSAP timeline on it, or use plain CSS animation.</p>${code(`
<div data-composition-id="main"
     data-duration="4" data-width="1080" data-height="1080">
  <h1 id="title">Tonight at eight</h1>
</div>
<script>
  const tl = gsap.timeline({ paused: true });
  tl.from("#title", { yPercent: 120, duration: 0.8, ease: "power3.out" });
  window.__timelines = { main: tl };
</script>`)}<p>In the video editor, open 3D, press Open an HTML folder, then press Export MP4. An agent does the same with <code>render_html</code>, looks at single moments with <code>preview_html</code>, and finds mistakes with <code>check_html</code>.</p></div></div></section>
<section class="bone"><div class="wrap answer"><h2>What works on the page?</h2><div class="scroll"><table><thead><tr><th scope="col">On your page</th><th scope="col">In the film</th></tr></thead><tbody>
<tr><td>CSS animations and transitions, Web Animations</td><td>Follow the film's clock</td></tr>
<tr><td>GSAP and three.js</td><td>Included, no download needed</td></tr>
<tr><td>Canvas, SVG, Lottie, glass blur</td><td>As in Chrome</td></tr>
<tr><td><code>setTimeout</code>, <code>setInterval</code>, <code>requestAnimationFrame</code></td><td>Work, but the film takes longer to draw</td></tr>
<tr><td><code>&lt;audio&gt;</code> with start, length, volume and fades</td><td>Mixed in</td></tr>
<tr><td><code>&lt;iframe&gt;</code> with your own file</td><td>Moves</td></tr>
<tr><td><code>&lt;iframe&gt;</code> with a page from the web</td><td>A still picture</td></tr>
</tbody></table></div></div></section>
<section class="sand"><div class="wrap answer"><h2>Which sizes can it save?</h2><div><p class="lead">Any width and height you set, as made, at half size for a quick look, or enlarged to 4K.</p><p>Wide, square and upright films all work. Export runs on the computer that has the studio open, so its speed depends on that computer and on how heavy the page is.</p><p><a class="cta" href="/setup">Set up Doom Studios</a></p></div></div></section>` },


];
