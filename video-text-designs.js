/* The gallery of text designs: each recipe below is one idea (a shape, a thickness, a light), made in several colours and fonts. */
(()=>{'use strict';
const V=window.StudioVideoText,P=[ // a main, b second, l light tint, d deep
 ['Ember','#ff914d','#ffd166','#ffe3cf','#241006'],['Cream','#f3e7d0','#c9a36a','#fffaf0','#1d1810'],['Ocean','#2f7bff','#67d4ff','#dbe9ff','#071634'],['Teal','#18b8a6','#b6f09c','#d3f6ef','#04211f'],
 ['Marigold','#ffc23d','#ff7a3d','#fff0c9','#2a1a02'],['Signal','#f2453d','#ffb199','#ffdedb','#2b0605'],['Rose','#ff7597','#ffd0a6','#ffe0e8','#2f0714'],['Leaf','#3fb56b','#e3e26a','#d9f3e0','#06210f'],
 ['Ice','#a9d8f5','#ffffff','#edf8ff','#0b2230'],['Lime','#c6f04a','#37d6a0','#f1ffd0','#161f02'],['Plum','#8b5cf0','#ff9ecb','#e9defe','#170a35'],['Ink','#ffffff','#9aa3b2','#ffffff','#0f1115']].map(([name,a,b,l,d])=>({name,a,b,l,d}));
const METAL=[['Gold','#fff4bf','#e2ab36','#8c5a10','#f9dd84'],['Silver','#ffffff','#aeb8c4','#59636f','#e9eef3'],['Copper','#ffe0c8','#d77b48','#6f2f14','#f3ad83'],['Steel','#dfe9f2','#7b93a8','#2d3d4c','#b9cad8'],['Rose gold','#ffe9e2','#e79b88','#8c4a3d','#f7c9bb'],['Bronze','#f3dca6','#a9742c','#4d2f0d','#d9ab5c'],['Emerald','#d9ffe9','#31b277','#0a4a31','#8ce6b9'],['Sapphire','#dcecff','#3d7fe0','#0c2d66','#93bdf7']].map(([name,a,b,c,d])=>({name,a,b,c,d,k:'#120d06'}));
const BOLD=[['Montserrat',900],['Poppins',700],['Archivo Black',900],['Inter',800],['Anton',400]],CLEAN=[['Inter',600],['Poppins',600],['Montserrat',600]],SERIF=[['Playfair Display',700],['Cinzel',700],['Gelasio',700]],HAND=[['Caveat',700],['Dancing Script',700]],MONO=[['Inconsolata',700]],WIDE=[['Montserrat',800],['Cinzel',700],['Poppins',600]],HEAVY=[['Anton',400],['Archivo Black',900],['Montserrat',900]],HINDI=[['Poppins',700]],SCRIPT=[['Dancing Script',700]];
const bright=h=>{const [r,g,b]=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);return .299*r+.587*g+.114*b;},on=p=>bright(p.a)>.5?p.d:'#ffffff',soft=p=>bright(p.a)>.5?p.a:p.b,badge=p=>bright(p.a)>.85?p.d:p.a;
const LIST=[],GROUPS=[],slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),pick=s=>s.split(' ').map(i=>P[+i]);
const ALL=P,VIVID=pick('0 2 3 4 5 6 7 9 10'),SOFT=pick('1 8 6 11 4 3 0 9');
let group='';const G=name=>{group=name;GROUPS.push(name);};
/** One recipe: name, words to start with, fonts, colours, and the clip for one colour and font. */
function R(name,text,fonts,colours,make){colours.forEach((p,i)=>{const [font,weight]=fonts[i%fonts.length],{deco,...c}=make(p);LIST.push({id:slug(`${group} ${name} ${p.name}`),name,colour:p.name,group,order:i,clip:{text,font,weight,size:96,color:'#ffffff',width:.86,fadeIn:.2,fadeOut:.2,...c,...(deco?{deco}:{})}});});}
const tin=(id,d=.9,order)=>({tin:{id,d,...(order?{order}:{})}});

G('Titles');
R('Headline','Your headline here',BOLD,ALL,p=>({size:124,color:p.a,shadow:true,lineHeight:1.02}));
R('Headline and line','Your headline\nA short line that explains it',BOLD,ALL,p=>({size:120,color:p.a,lineHeight:1.02,deco:{sub:{size:.4,font:'Inter',weight:500,color:p.l}}}));
R('Small line first','A new chapter\nThe big headline',BOLD,ALL,p=>({size:122,color:'#ffffff',lineHeight:1.02,deco:{sub:{main:1,size:.36,weight:600,font:'Inter',color:p.a}}}));
R('Colour block','Say it loud',HEAVY,ALL,p=>({size:128,color:on(p),box:'solid',boxColor:p.a,boxOpacity:1,lineHeight:1.02}));
R('Line blocks','One idea\non every line',BOLD,ALL,p=>({size:108,color:on(p),box:'highlight',boxColor:p.a,boxOpacity:1,lineHeight:1.24}));
R('Wide capitals','First light',WIDE,ALL,p=>({size:84,color:p.a,spacing:22,deco:{caps:true,frame:{kind:'lines',color:p.b,w:.03,pad:.12}}}));
R('Framed','The story',WIDE,ALL,p=>({size:96,color:p.l,spacing:8,deco:{caps:true,frame:{kind:'box',color:p.a,w:.05,r:0,pad:.2}}}));
R('Corner marks','In focus',BOLD,ALL,p=>({size:112,deco:{frame:{kind:'corners',color:p.a,w:.07,pad:.18}}}));
R('Side bar','Three things\nto know today',CLEAN,ALL,p=>({size:96,align:'left',deco:{frame:{kind:'bar',color:p.a,w:.1}}}));
R('Underlined','Make it simple',BOLD,ALL,p=>({size:112,color:p.l,deco:{frame:{kind:'underline',color:p.a,w:.09}}}));
R('Block shadow','Big news',HEAVY,VIVID,p=>({size:136,color:p.d,deco:{frame:{kind:'raised',fill:p.l,color:p.a,w:.05,pad:.06}}}));
R('Serif title','The quiet\nyears',SERIF,SOFT,p=>({size:128,color:p.l,lineHeight:1,deco:{soft:{color:p.d,blur:.35,y:.1}}}));

G('Captions');
R('Classic outline','This is how the line looks',BOLD,ALL,p=>({size:66,color:p.a,y:.78,deco:{line1:{w:.075,color:'#000000'}}}));
R('Soft bar','This is how the line looks',CLEAN,ALL,p=>({size:56,color:p.l,y:.78,box:'solid',boxColor:p.d,boxOpacity:.78}));
R('Colour pill','This is how the line looks',CLEAN,ALL,p=>({size:54,color:on(p),y:.78,box:'pill',boxColor:p.a,boxOpacity:1}));
R('Marked lines','This is how the line looks\nwhen it needs two',CLEAN,ALL,p=>({size:56,color:on(p),y:.78,lineHeight:1.3,box:'highlight',boxColor:p.a,boxOpacity:1}));
R('Big word','Word',HEAVY,VIVID,p=>({size:150,color:p.a,y:.62,deco:{caps:true,line1:{w:.06,color:'#000000'},depth:{size:.1,angle:20,color:'#000000'}}}));
R('White edge','Watch this part',BOLD,VIVID,p=>({size:80,color:p.a,y:.74,deco:{line1:{w:.09,color:'#ffffff'},soft:{color:'#000000',blur:.3,y:.1}}}));
R('Two edges','Wait for it',HEAVY,VIVID,p=>({size:92,y:.74,deco:{line1:{w:.06,color:p.a},line2:{w:.05,color:p.d}}}));
R('Slanted','Right now',HEAVY,VIVID,p=>({size:84,color:on(p),y:.76,deco:{tilt:-3,frame:{kind:'slant',fill:p.a}}}));
R('Subtitle','quiet music\nThis is how the line looks',CLEAN,SOFT,p=>({size:54,color:p.l,y:.82,shadow:true,deco:{sub:{main:1,size:.72,weight:400,color:p.b,italic:true}}}));

G('Name bars');
R('Solid bar','Name Surname\nRole, Company',CLEAN,ALL,p=>({size:62,color:on(p),align:'left',x:.36,y:.84,box:'solid',boxColor:p.a,boxOpacity:1,...tin('slide-from-left-line-by-line',.6),deco:{sub:{size:.62,weight:500,color:on(p)}}}));
R('Side line','Name Surname\nRole, Company',CLEAN,ALL,p=>({size:66,align:'left',x:.36,y:.84,shadow:true,...tin('slide-from-left-line-by-line',.6),deco:{sub:{size:.6,weight:500,color:soft(p)},frame:{kind:'bar',color:p.a,w:.09}}}));
R('Underline','Name Surname\nRole, Company',SERIF,SOFT,p=>({size:66,color:p.l,align:'left',x:.36,y:.84,deco:{sub:{size:.5,font:'Inter',weight:500,color:soft(p)},frame:{kind:'underline',color:p.a,w:.05,pad:.04}}}));
R('Dark card','Name Surname\nRole, Company',CLEAN,ALL,p=>({size:60,color:p.l,align:'left',x:.36,y:.84,deco:{sub:{size:.62,weight:500,color:soft(p)},frame:{kind:'box',fill:p.d,o:.94,color:p.a,w:.04,r:.22,pad:.12}}}));
R('Raised card','Name Surname\nRole, Company',BOLD,VIVID,p=>({size:60,color:p.d,align:'left',x:.36,y:.84,deco:{sub:{size:.6,font:'Inter',weight:600,color:p.d},frame:{kind:'raised',fill:p.l,color:p.a,w:.05,off:.15,pad:.08}}}));
R('Slanted bar','Name Surname\nRole, Company',BOLD,VIVID,p=>({size:60,color:on(p),align:'left',x:.36,y:.84,deco:{sub:{size:.6,font:'Inter',weight:600,color:on(p)},frame:{kind:'slant',fill:p.a,pad:.04}}}));
R('Corner marks','Name Surname\nRole, Company',CLEAN,SOFT,p=>({size:60,y:.84,deco:{sub:{size:.58,weight:500,color:soft(p)},frame:{kind:'corners',color:p.a,w:.05,pad:.12}}}));
R('Account','@yourname',CLEAN,ALL,p=>({size:58,color:p.d,y:.86,deco:{frame:{kind:'card',fill:p.l,color:badge(p),pad:.02}}}));

G('Quotes');
R('Big mark','The best time to start\nwas before you were ready.',SERIF,ALL,p=>({size:64,color:p.l,lineHeight:1.2,deco:{frame:{kind:'quote',color:p.a,pad:1.5,o:.95}}}));
R('With a name','Make the next right thing easy.\nName Surname',SERIF,ALL,p=>({size:84,color:p.l,lineHeight:1.14,deco:{sub:{size:.4,font:'Inter',weight:600,color:soft(p),gap:.35}}}));
R('Side bar','What you repeat\nis what you become.',SERIF,SOFT,p=>({size:80,color:p.l,align:'left',italic:true,lineHeight:1.2,deco:{frame:{kind:'bar',color:p.a,w:.06}}}));
R('Speech bubble','That is exactly\nwhat I needed',CLEAN,ALL,p=>({size:70,color:on(p),deco:{frame:{kind:'bubble',fill:p.a,pad:.12}}}));
R('Reply bubble','Say more about that',CLEAN,VIVID,p=>({size:64,color:p.d,deco:{frame:{kind:'bubble',fill:p.l,color:p.a,w:.05,right:true,pad:.12}}}));
R('Between lines','Less, but better',SERIF,SOFT,p=>({size:92,color:p.l,italic:true,deco:{frame:{kind:'lines',color:p.a,w:.025,pad:.25}}}));
R('Handwritten','note to self:\nkeep going',HAND,SOFT,p=>({size:120,color:p.a,lineHeight:1,deco:{tilt:-4}}));
R('Paper card','Small steps count.\nName Surname',SERIF,VIVID,p=>({size:76,color:p.d,deco:{sub:{size:.42,font:'Inter',weight:600,color:p.d,gap:.3},frame:{kind:'box',fill:p.l,r:.12,pad:.3}}}));

G('Numbers');
R('Big number','72%',BOLD,ALL,p=>({size:300,color:p.a,lineHeight:1,...tin('rise-letter-by-letter',.7)}));
R('Number and label','128\nlessons finished',BOLD,ALL,p=>({size:270,color:p.a,lineHeight:.96,deco:{sub:{size:.21,font:'Inter',weight:600,color:'#ffffff',gap:.02}}}));
R('Outlined number','07',HEAVY,ALL,p=>({size:320,color:p.a,lineHeight:1,deco:{fill:{kind:'hollow',a:p.a,w:.02}}}));
R('Gradient number','3×',BOLD,VIVID,p=>({size:320,color:p.a,lineHeight:1,deco:{fill:{kind:'gradient',a:p.b,b:p.a,angle:20}}}));
R('Deep number','24',HEAVY,VIVID,p=>({size:320,color:p.l,lineHeight:1,deco:{depth:{size:.16,angle:45,color:p.a,b:p.d}}}));
R('Step','Step 1\nChoose a place',BOLD,ALL,p=>({size:100,deco:{sub:{main:1,size:.5,color:p.a}}}));
R('Countdown','3',HEAVY,VIVID,p=>({size:380,color:p.a,lineHeight:1,...tin('slam-letter-by-letter',.4),deco:{line1:{w:.035,color:p.d},frame:{kind:'circle',color:p.b,w:.03,pad:.12}}}));
R('In a frame','No. 1',WIDE,SOFT,p=>({size:170,color:p.a,deco:{frame:{kind:'double',color:p.a,w:.03,r:0,pad:.16}}}));
R('Split number','50/50',HEAVY,VIVID,p=>({size:240,color:p.a,lineHeight:1,deco:{fill:{kind:'split',a:p.a,b:p.l}}}));

G('Buttons');
R('Pill','Follow for more',CLEAN,ALL,p=>({size:62,color:on(p),y:.84,deco:{frame:{kind:'pill',fill:p.a,pad:.16}}}));
R('Outlined pill','See how it works',CLEAN,ALL,p=>({size:60,color:p.l,y:.84,deco:{frame:{kind:'pill',color:p.a,w:.05,pad:.16}}}));
R('Raised button','Try it today',BOLD,VIVID,p=>({size:64,color:p.d,y:.84,deco:{frame:{kind:'raised',fill:p.l,color:p.a,w:.05,r:.2,pad:.14}}}));
R('Arrow','Next part',BOLD,ALL,p=>({size:62,color:on(p),y:.84,deco:{frame:{kind:'arrow',fill:p.a,pad:.1}}}));
R('Play','Watch the full video',CLEAN,ALL,p=>({size:54,color:p.d,y:.84,deco:{frame:{kind:'play',fill:p.l,color:badge(p),pad:.06}}}));
R('Search','your brand name',CLEAN,VIVID,p=>({size:54,weight:500,color:'#23262d',y:.84,...tin('typewriter-letter-by-letter',1.4),deco:{frame:{kind:'search',fill:'#ffffff',color:p.a,pad:.06}}}));
R('Underlined link','Link in bio',BOLD,ALL,p=>({size:72,color:p.a,y:.84,deco:{frame:{kind:'underline',color:p.a,w:.06}}}));
R('Ticket','Save your seat',BOLD,VIVID,p=>({size:64,color:on(p),y:.84,deco:{frame:{kind:'ticket',fill:p.a,pad:.14}}}));

G('Labels');
R('Tag','New',BOLD,ALL,p=>({size:72,color:on(p),y:.2,deco:{frame:{kind:'box',fill:p.a,r:.12}}}));
R('Hexagon','Tip',BOLD,ALL,p=>({size:72,color:on(p),y:.2,deco:{frame:{kind:'hex',fill:p.a}}}));
R('Stamp','Approved',HEAVY,ALL,p=>({size:104,color:p.a,y:.3,spacing:4,deco:{caps:true,tilt:-9,frame:{kind:'double',color:p.a,w:.05,r:.12,pad:.08}}}));
R('Tape','Do not miss',HEAVY,VIVID,p=>({size:78,color:on(p),y:.3,deco:{caps:true,tilt:-3,frame:{kind:'tape',fill:p.a}}}));
R('Ribbon','Episode one',WIDE,VIVID,p=>({size:66,color:on(p),y:.22,deco:{frame:{kind:'ribbon',fill:p.a,color:p.b}}}));
R('Burst','Wow!',HEAVY,VIVID,p=>({size:110,color:on(p),y:.3,deco:{tilt:-8,frame:{kind:'burst',fill:p.a}}}));
R('Sticker','hello',BOLD,VIVID,p=>({size:130,color:p.a,y:.3,deco:{tilt:-6,line1:{w:.11,color:'#ffffff'},soft:{color:'#000000',blur:.22,y:.12}}}));
R('Circled','this one',HAND,ALL,p=>({size:120,color:p.l,y:.4,deco:{frame:{kind:'circle',color:p.a,w:.04}}}));
R('Film strip','Scene 4',MONO,SOFT,p=>({size:74,color:p.d,y:.25,deco:{frame:{kind:'perforated',fill:p.a,color:p.d,pad:.12}}}));

G('Lists');
R('Ticks','✓  Plan the week\n✓  Make one thing\n✓  Share it',CLEAN,ALL,p=>({size:72,color:p.l,align:'left',lineHeight:1.45,...tin('rise-line-by-line',1.2),deco:{frame:{kind:'bar',color:p.a,w:.05}}}));
R('Card','1.  First point\n2.  Second point\n3.  Third point',CLEAN,ALL,p=>({size:66,color:p.d,align:'left',lineHeight:1.5,...tin('fade-line-by-line',1.2),deco:{frame:{kind:'box',fill:p.l,color:p.a,w:.06,r:.25,pad:.22}}}));
R('With a heading','What you need\n•  One clear idea\n•  Ten quiet minutes\n•  A pencil',BOLD,ALL,p=>({size:92,color:p.a,align:'left',lineHeight:1.2,...tin('rise-line-by-line',1.4),deco:{sub:{size:.62,font:'Inter',weight:500,color:'#ffffff',gap:.1}}}));
R('Line blocks','Fewer steps\nClear words\nOne button',BOLD,VIVID,p=>({size:76,color:on(p),align:'left',lineHeight:1.36,box:'highlight',boxColor:p.a,boxOpacity:1,...tin('slide-from-left-line-by-line',1)}));
R('Handwritten','- milk and eggs\n- call grandma\n- finish the film',HAND,SOFT,p=>({size:100,color:p.a,align:'left',lineHeight:1.12}));

G('Gradient');
R('Top to bottom','Golden hour',BOLD,VIVID,p=>({size:140,color:p.a,deco:{fill:{kind:'gradient',a:p.l,b:p.a}}}));
R('Side to side','Moving forward',BOLD,VIVID,p=>({size:128,color:p.a,deco:{fill:{kind:'gradient',a:p.a,b:p.b,angle:90}}}));
R('Three colours','Summer nights',HEAVY,VIVID,p=>({size:136,color:p.a,deco:{fill:{kind:'gradient',a:p.b,b:p.a,c:p.l,angle:60}}}));
R('Into the dark','Slowly fading',BOLD,ALL,p=>({size:140,color:p.a,deco:{fill:{kind:'gradient',a:p.a,b:p.a,c:p.d},line1:{w:.014,color:p.a}}}));
R('Gradient with edge','Level up',HEAVY,VIVID,p=>({size:150,color:p.a,deco:{fill:{kind:'gradient',a:p.b,b:p.a},line1:{w:.05,color:p.d},line2:{w:.02,color:p.l}}}));
R('Serif fade','Evening edition',SERIF,SOFT,p=>({size:132,color:p.a,deco:{fill:{kind:'gradient',a:'#ffffff',b:p.b,angle:90}}}));

G('Neon');
R('Tube sign','Open late',HAND,VIVID,p=>({size:170,color:p.l,...tin('flicker-on-letter-by-letter',1.1),deco:{glow:{color:p.a,size:.5}}}));
R('Outline tube','Tonight',BOLD,VIVID,p=>({size:150,color:p.d,...tin('flicker-on-letter-by-letter',1.1),deco:{glow:{color:p.a,size:.35},line1:{w:.028,color:p.l}}}));
R('Glowing capitals','Live',WIDE,VIVID,p=>({size:150,spacing:14,deco:{caps:true,glow:{color:p.a,size:.7}}}));
R('Sign in a box','Coffee',HAND,VIVID,p=>({size:150,color:p.l,deco:{glow:{color:p.a,size:.45},frame:{kind:'box',color:p.a,w:.035,r:.25,pad:.14}}}));

G('3D');
R('Solid block','Stand out',HEAVY,VIVID,p=>({size:150,color:p.l,deco:{depth:{size:.2,angle:45,color:p.a,b:p.d}}}));
R('Long shadow','Far away',BOLD,VIVID,p=>({size:150,color:p.l,deco:{depth:{size:.62,angle:50,color:p.a,b:p.d}}}));
R('Lifted','Float',BOLD,ALL,p=>({size:170,color:p.a,deco:{soft:{color:'#000000',blur:.28,x:.02,y:.26},depth:{size:.05,angle:0,color:p.b,b:p.d}}}));
R('Thick and outlined','Power up',HEAVY,VIVID,p=>({size:150,color:p.a,deco:{line1:{w:.035,color:p.d},depth:{size:.17,angle:-35,color:p.b,b:p.d}}}));
R('Standing','Tall order',HEAVY,ALL,p=>({size:150,color:p.l,deco:{depth:{size:.26,angle:0,color:p.a,b:p.d}}}));
R('Toy letters','Play time',BOLD,VIVID,p=>({size:150,color:p.a,deco:{path:{kind:'loose',amount:.16},line1:{w:.05,color:'#ffffff'},depth:{size:.14,angle:20,color:p.b}}}));
R('Hard shadow','Comic relief',HEAVY,VIVID,p=>({size:140,color:p.a,deco:{line1:{w:.03,color:'#111111'},depth:{size:.09,angle:45,color:p.l}}}));

G('Outline');
R('Thin outline','Just the edge',BOLD,ALL,p=>({size:140,color:p.a,deco:{fill:{kind:'hollow',a:p.a,w:.012}}}));
R('Bold outline','Hollow',HEAVY,ALL,p=>({size:180,color:p.a,deco:{fill:{kind:'hollow',a:p.a,w:.035}}}));
R('Echo down','Again and again',HEAVY,VIVID,p=>({size:130,color:p.a,deco:{echo:{n:4,y:.24,color:p.a,w:.011,fade:.8}}}));
R('Echo aside','Faster',HEAVY,VIVID,p=>({size:150,color:p.l,italic:true,deco:{echo:{n:5,x:-.1,color:p.a,w:.012,fade:.85}}}));
R('Filled echo','Retro wave',BOLD,VIVID,p=>({size:140,color:p.l,deco:{echo:{n:4,x:.045,y:.06,color:p.a,b:p.d,solid:true,fade:0}}}));
R('Outline and line','Behind the scenes\nThe making of',HEAVY,ALL,p=>({size:128,color:p.a,lineHeight:1,deco:{fill:{kind:'hollow',a:p.a,w:.014},sub:{size:.42,font:'Inter',weight:600,color:'#ffffff'}}}));

G('Retro');
R('Two tones','Saturday',HEAVY,VIVID,p=>({size:150,color:p.a,deco:{fill:{kind:'split',a:p.b,b:p.a},line1:{w:.04,color:p.d}}}));
R('Striped','Night drive',HEAVY,VIVID,p=>({size:150,color:p.a,deco:{fill:{kind:'stripes',a:p.a,b:p.l,n:9}}}));
R('Sunset bands','West coast',HEAVY,VIVID,p=>({size:150,color:p.a,deco:{fill:{kind:'bands',a:p.l,b:p.b,c:p.a},line1:{w:.035,color:p.d}}}));
R('Dotted','Pop art',HEAVY,VIVID,p=>({size:160,color:p.a,deco:{fill:{kind:'dots',a:p.l,b:p.a},line1:{w:.04,color:'#141414'},depth:{size:.08,angle:45,color:p.a}}}));
R('Woven','Weekend',HEAVY,VIVID,p=>({size:160,color:p.a,deco:{fill:{kind:'weave',a:p.a,b:p.b}}}));
R('Diner sign','Good times',HAND,VIVID,p=>({size:180,color:p.l,deco:{tilt:-6,depth:{size:.09,angle:35,color:p.a,b:p.d},frame:{kind:'underline',color:p.b,w:.05}}}));
R('Sliced','Cut here',HEAVY,ALL,p=>({size:170,color:p.a,deco:{cut:{at:-.03,h:.07}}}));

G('Metal');
R('Polished','Prestige',SERIF,METAL,p=>({size:150,color:p.b,deco:{fill:{kind:'gradient',a:p.a,b:p.b,c:p.c,d:p.d},soft:{color:'#000000',blur:.25,y:.08}}}));
R('Cast block','Champion',HEAVY,METAL,p=>({size:150,color:p.b,deco:{fill:{kind:'gradient',a:p.a,b:p.b,c:p.d},depth:{size:.14,angle:20,color:p.c,b:p.k}}}));
R('Engraved plate','Est. 2026',WIDE,METAL,p=>({size:92,color:p.k,deco:{caps:true,frame:{kind:'double',fill:p.b,color:p.c,w:.04,r:.12,pad:.12}}}));
R('Fine line','Maison',WIDE,METAL,p=>({size:130,color:p.b,spacing:20,deco:{caps:true,fill:{kind:'gradient',a:p.d,b:p.b,angle:90},frame:{kind:'lines',color:p.b,w:.015,pad:.1}}}));
R('Script','Forever',SCRIPT,METAL,p=>({size:190,color:p.b,deco:{fill:{kind:'gradient',a:p.a,b:p.b,c:p.d,angle:60},soft:{color:'#000000',blur:.2,y:.06}}}));

G('Glitch');
R('Colour shift','Signal lost',HEAVY,VIVID,p=>({size:140,...tin('flicker-on-letter-by-letter',.6),deco:{ghost:{a:p.a,b:p.b,x:.055}}}));
R('Wide shift','Error 404',MONO,VIVID,p=>({size:140,color:p.l,deco:{ghost:{a:p.a,b:p.b,x:.08,y:.02},cut:{at:.1,h:.035}}}));
R('Broken line','Static',HEAVY,VIVID,p=>({size:180,color:p.l,deco:{ghost:{a:p.a,b:p.b,x:.05},cut:{at:-.12,h:.05}}}));

G('Curved');
R('Arch','Over the rainbow',BOLD,ALL,p=>({size:104,color:p.a,deco:{path:{kind:'arc',amount:95}}}));
R('Smile','Have a lovely day',BOLD,SOFT,p=>({size:98,color:p.a,deco:{path:{kind:'arc',amount:-80}}}));
R('Ring','Made by hand, every single day',WIDE,SOFT,p=>({size:58,color:p.a,width:2,deco:{caps:true,path:{kind:'arc',amount:320}}}));
R('Wave','Go with the flow',BOLD,VIVID,p=>({size:108,color:p.a,deco:{path:{kind:'wave',amount:.2}}}));
R('Climbing','Step by step',BOLD,VIVID,p=>({size:112,color:p.l,deco:{path:{kind:'steps',amount:.42},depth:{size:.07,angle:45,color:p.a}}}));
R('Loose letters','cut and paste',HEAVY,VIVID,p=>({size:128,color:p.a,deco:{path:{kind:'loose',amount:.3},line1:{w:.06,color:p.l}}}));
R('Arch with edge','Welcome back',HEAVY,VIVID,p=>({size:118,color:p.l,deco:{path:{kind:'arc',amount:70},line1:{w:.05,color:p.a},depth:{size:.1,angle:0,color:p.b}}}));

G('Handwritten');
R('Pen','a little note',HAND,ALL,p=>({size:150,color:p.a,...tin('typewriter-letter-by-letter',1)}));
R('Marker line','remember this',HAND,ALL,p=>({size:140,deco:{frame:{kind:'marker',fill:p.a===p.l?p.b:p.a},line1:{w:.04,color:p.d}}}));
R('Wavy underline','so good',HAND,VIVID,p=>({size:160,color:p.l,deco:{frame:{kind:'wave',color:p.a,w:.05}}}));
R('Brush stroke','Fresh start',HAND,VIVID,p=>({size:150,color:on(p),deco:{frame:{kind:'brush',fill:p.a,pad:.04}}}));
R('Crossed out','the old way',HAND,ALL,p=>({size:140,color:p.l,deco:{frame:{kind:'strike',color:p.a===p.l?p.b:p.a,w:.07}}}));
R('Signature','Name Surname',SCRIPT,SOFT,p=>({size:140,color:p.a,deco:{tilt:-5,frame:{kind:'underline',color:p.a,w:.02}}}));

G('Cinema');
R('Opening title','The long way home',WIDE,SOFT,p=>({size:64,color:p.l,spacing:20,width:.94,...tin('focus-letter-by-letter',1.8,'middle'),deco:{caps:true}}));
R('Film and director','Northern light\nA film by Name Surname',SERIF,SOFT,p=>({size:120,color:p.l,lineHeight:1,...tin('focus-line-by-line',1.6),deco:{sub:{size:.28,font:'Inter',weight:500,color:p.a,gap:.3,spacing:.12}}}));
R('Place and time','Kolkata\n6:40 in the morning',CLEAN,SOFT,p=>({size:76,color:p.l,align:'left',x:.34,y:.8,...tin('typewriter-letter-by-letter',1.3),deco:{sub:{size:.58,weight:400,color:p.a}}}));
R('Chapter','Chapter two\nThe turning point',SERIF,SOFT,p=>({size:110,color:p.l,deco:{sub:{main:1,size:.36,font:'Inter',weight:500,color:p.a},frame:{kind:'lines',color:p.a,w:.018,pad:.25}}}));
R('Trailer word','Soon',HEAVY,ALL,p=>({size:240,color:p.a,spacing:16,...tin('slam-line-by-line',.5),deco:{caps:true,fill:{kind:'gradient',a:'#ffffff',b:p.a===p.l?p.b:p.a},soft:{color:'#000000',blur:.3,y:.08}}}));
R('The end','The end',SERIF,SOFT,p=>({size:118,color:p.l,italic:true,deco:{frame:{kind:'rules',color:p.a,w:.02}}}));

G('Screens');
R('Code window','const idea = "yours"\nship(idea)',MONO,ALL,p=>({size:58,weight:400,color:p.a,align:'left',lineHeight:1.45,...tin('typewriter-letter-by-letter',1.6),deco:{frame:{kind:'window',fill:p.d,color:p.b,w:.015,pad:.12}}}));
R('Light window','Untitled\nStart writing here',CLEAN,VIVID,p=>({size:74,color:'#1c1f26',align:'left',deco:{sub:{size:.62,weight:400,color:'#5c6370'},frame:{kind:'window',fill:p.l,one:p.a,pad:.14}}}));
R('Notification','Your film is ready\nTap to watch it',CLEAN,ALL,p=>({size:56,color:'#15171c',align:'left',...tin('slide-from-right-line-by-line',.5),deco:{sub:{size:.78,weight:400,color:'#4a505c'},frame:{kind:'card',fill:'#f4f5f7',color:badge(p),pad:.1}}}));
R('Message sent','On my way',CLEAN,ALL,p=>({size:60,weight:500,color:on(p),deco:{frame:{kind:'bubble',fill:p.a,right:true,pad:.06}}}));
R('Old terminal','> loading memories_',MONO,VIVID,p=>({size:64,weight:400,color:p.a,...tin('typewriter-letter-by-letter',1.4),deco:{glow:{color:p.a,size:.18}}}));

G('Dates');
R('Save the date','Save the date\n21 March',SERIF,ALL,p=>({size:140,color:p.a,deco:{sub:{main:1,size:.34,font:'Inter',weight:600,color:p.l}}}));
R('Calendar card','14\nDecember',BOLD,VIVID,p=>({size:220,color:p.d,lineHeight:1,deco:{sub:{size:.25,color:p.d,weight:700},frame:{kind:'raised',fill:p.l,color:p.a,w:.04,r:.1,pad:.06}}}));
R('Opening hours','Open daily\n9 to 9',WIDE,SOFT,p=>({size:150,color:p.a,deco:{sub:{main:1,size:.34,color:p.l},frame:{kind:'lines',color:p.a,w:.018,pad:.16}}}));
R('Event ticket','Doors at 7\nHall B, Row 4',BOLD,VIVID,p=>({size:92,color:on(p),deco:{sub:{size:.46,font:'Inter',weight:600,color:on(p)},frame:{kind:'ticket',fill:p.a,pad:.2}}}));

G('Hindi');
R('Headline','आज से नई शुरुआत',HINDI,ALL,p=>({size:124,color:p.a,shadow:true,lineHeight:1.25}));
R('Headline and line','अपना समय बचाइए\nहर काम एक ही जगह',HINDI,ALL,p=>({size:108,color:p.a,lineHeight:1.25,deco:{sub:{size:.5,weight:500,color:p.l,gap:.08}}}));
R('Colour block','ध्यान दीजिए',HINDI,ALL,p=>({size:116,color:on(p),lineHeight:1.3,deco:{frame:{kind:'box',fill:p.a,r:.14}}}));
R('Caption','यह लाइन ऐसी दिखेगी',HINDI,ALL,p=>({size:66,color:p.a,y:.78,lineHeight:1.3,deco:{line1:{w:.07,color:'#000000'}}}));
R('Block letters','कमाल है',HINDI,VIVID,p=>({size:170,color:p.l,lineHeight:1.25,deco:{depth:{size:.14,angle:45,color:p.a,b:p.d}}}));
R('Gradient','सपनों की उड़ान',HINDI,VIVID,p=>({size:130,color:p.a,lineHeight:1.25,deco:{fill:{kind:'gradient',a:p.l,b:p.a}}}));
R('Sticker','वाह!',HINDI,VIVID,p=>({size:170,color:p.a,lineHeight:1.25,deco:{tilt:-6,line1:{w:.09,color:'#ffffff'},soft:{color:'#000000',blur:.22,y:.1}}}));
R('Speech bubble','चलो शुरू करते हैं',HINDI,ALL,p=>({size:76,color:on(p),lineHeight:1.3,deco:{frame:{kind:'bubble',fill:p.a,pad:.1}}}));
R('Neon','शुभ संध्या',HINDI,VIVID,p=>({size:140,color:p.l,lineHeight:1.25,deco:{glow:{color:p.a,size:.5}}}));

const BY=new Map(LIST.map(d=>[d.id,d])),SHOWN=[...LIST].sort((a,b)=>a.order-b.order); // one of every recipe comes before the next colour of the first
Object.assign(V,{LIST:SHOWN,GROUPS,get:id=>BY.get(id),
 catalog:()=>SHOWN.map(({id,name,colour,group,clip})=>({id,name:`${name}, ${colour}`,group,lines:clip.text.split('\n').length}))});
/** A small picture of a design, or of one moment of its animation. */
V.thumb=(cv,design,FX,t=null)=>{const g=cv.getContext('2d'),c={align:'center',spacing:0,lineHeight:1.15,box:'none',...design.clip,x:.5,y:.5,duration:99},W=1080,H=1080;g.setTransform(1,0,0,1,0,0);g.fillStyle='#1b1c20';g.fillRect(0,0,cv.width,cv.height);
 const L=V.layout(g,c,W,H),f=c.deco?.frame,s=c.size,turn=c.deco?.path?.kind==='arc'?Math.abs(c.deco.path.amount)*Math.PI/180:0,R=turn?L.bw/turn:0,pad=(f?.pad||0)*2,wide=turn?(turn>Math.PI?2*R:2*R*Math.sin(turn/2)):L.bw,tall=(turn?R*(1-Math.cos(turn/2)):0)+L.bh;
 const side={card:2.4,play:1.9,search:1.9,burst:2,rules:3,ribbon:1.5,perforated:1.8,arrow:1.5,window:1.5,circle:1.7,hex:1.6,double:1}[f?.kind]??(f||c.box!=='none'?1:.45),up={window:1.5,burst:1.9,circle:1,bubble:1.2,quote:.4,ribbon:.9}[f?.kind]??(f||c.box!=='none'?.65:.35),k=Math.min(cv.width*.96/(wide+s*(side+pad)),cv.height*.94/(tall+s*(up+pad*.6)),cv.height*.46/s);
 g.setTransform(k,0,0,k,cv.width/2-W*k/2,cv.height/2-H*k/2);g.save();V.draw(g,c,t,{W,H,FX});g.restore();g.setTransform(1,0,0,1,0,0);};
})();
