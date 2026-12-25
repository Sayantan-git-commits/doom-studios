(function(root){'use strict';
// The sectioned template library: 45 sections in 7 groups, 24 layouts each, every one an original editable composition.
// Nothing here is copied from another template service. Copy is placeholder text written for each section.
const C=root.StudioCore||(typeof require==='function'?require('./core.js'):null);

// ---------- Styles: colour + type pairs ----------
const THEMES={
 cream:{label:'Cream editorial',bg:'#f2ede4',ink:'#1c1a17',accent:'#c2410c',soft:'#e4dac8',display:'Playfair Display',dw:700,body:'Inter',script:'Dancing Script'},
 night:{label:'Night neon',bg:'#0f1020',ink:'#f5f3ff',accent:'#c6ff3d',soft:'#23264a',display:'Anton',dw:400,body:'Inter',caps:true},
 pastel:{label:'Pastel pop',bg:'#ffe9ef',ink:'#2b1d3a',accent:'#ff4f7b',soft:'#ffcfdb',display:'Archivo Black',dw:400,body:'Poppins'},
 forest:{label:'Forest calm',bg:'#e6ede3',ink:'#1f3a2c',accent:'#2f7a52',soft:'#cddbc8',display:'Gelasio',dw:700,body:'Inter'},
 sunny:{label:'Sunny bold',bg:'#ffd23f',ink:'#161618',accent:'#d62828',soft:'#ffe58a',display:'Archivo Black',dw:400,body:'Montserrat',caps:true},
 royal:{label:'Royal festive',bg:'#3b0a2a',ink:'#fbe7c6',accent:'#f2b134',soft:'#5a1a43',display:'Cinzel',dw:700,body:'Poppins',script:'Dancing Script'},
 ocean:{label:'Ocean clean',bg:'#eaf3fb',ink:'#0d2c45',accent:'#1f6feb',soft:'#cfe2f3',display:'Montserrat',dw:800,body:'Inter'},
 mono:{label:'Mono poster',bg:'#ffffff',ink:'#111111',accent:'#ff3b1f',soft:'#ececec',display:'Anton',dw:400,body:'Inconsolata',caps:true},
 blush:{label:'Blush luxe',bg:'#f6e8e1',ink:'#4a2c2a',accent:'#b0636f',soft:'#ebd3c9',display:'Playfair Display',dw:600,italic:true,body:'Montserrat',script:'Dancing Script'},
 midnight:{label:'Midnight gold',bg:'#121826',ink:'#f6f4ee',accent:'#d4a64a',soft:'#222b3d',display:'Cinzel',dw:600,body:'Inter',caps:true},
 retro:{label:'Retro warm',bg:'#f4e3c3',ink:'#3d2314',accent:'#e2711d',soft:'#e7cd9c',display:'Archivo Black',dw:400,body:'Gelasio'},
 mint:{label:'Mint fresh',bg:'#e3f8ee',ink:'#0b3b2e',accent:'#0f9f6e',soft:'#bfead6',display:'Poppins',dw:700,body:'Poppins'},
 lavender:{label:'Lavender',bg:'#efe9fb',ink:'#2a1f4a',accent:'#6d3df5',soft:'#dcd0f7',display:'Montserrat',dw:900,body:'Inter'},
 chalk:{label:'Chalkboard',bg:'#1f2d27',ink:'#f1efe7',accent:'#f6c453',soft:'#2e3f37',display:'Caveat',dw:700,body:'Inter',script:'Caveat'},
 earth:{label:'Terracotta',bg:'#eee0cf',ink:'#3a2418',accent:'#a64b2a',soft:'#dfc7ad',display:'Gelasio',dw:700,body:'Montserrat'},
 electric:{label:'Electric blue',bg:'#1c3ff0',ink:'#ffffff',accent:'#ffe14d',soft:'#3557ff',display:'Archivo Black',dw:400,body:'Inter',caps:true},
 cinema:{label:'Cinema red',bg:'#151515',ink:'#f4f1ea',accent:'#e63946',soft:'#262626',display:'Anton',dw:400,body:'Montserrat',caps:true},
 peach:{label:'Peach soda',bg:'#ffe8d6',ink:'#3b1f14',accent:'#ff6b35',soft:'#ffd0b0',display:'Poppins',dw:700,body:'Poppins'}
};
const hex=v=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));
const mix=(a,b,k)=>'#'+hex(a).map((x,i)=>Math.round(x+(hex(b)[i]-x)*k).toString(16).padStart(2,'0')).join('');
const lum=v=>{const [r,g,b]=hex(v).map(x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4);});return .2126*r+.7152*g+.0722*b;};
const contrast=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
for(const [key,t] of Object.entries(THEMES)){t.key=key;t.dark=lum(t.bg)<.2;t.muted=mix(t.ink,t.bg,.3);t.onAccent=contrast(t.accent,'#ffffff')>=contrast(t.accent,t.ink)&&contrast(t.accent,'#ffffff')>=3?'#ffffff':(contrast(t.accent,t.ink)>=3?t.ink:'#111111');t.photo=mix(t.soft,t.ink,.08);t.script=t.script||t.display;}

// ---------- Sections ----------
// copy: [kicker, title, sub, cta, info, items, [number, label]]
const S=(group,label,themes,deco,copies)=>({group,label,themes,deco,copies,slug:label.toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')});
const SECTIONS=[
// Business
S('Business','Announcement',['ocean','mono','lavender','cream'],['sparkle','dots','arc'],[
 ['Big news','We are moving to a new home','Same team, more space and a fresh start. Come and see us.','Learn more','From 1 March \u00b7 New address',['Bigger studio','New services','Same friendly team'],['01','New chapter']],
 ['Update','Something new is on the way','A quick note for everyone who has been with us from the start.','Read the update','Posted today',['What changes','What stays','What is next'],['3','Things to know']],
 ['Announcing','Our new opening hours','Now open longer on weekdays so you can drop by after work.','See timings','Mon to Sat \u00b7 9 am to 9 pm',['Weekdays till 9','Saturday open','Sunday closed'],['9pm','Open till']]]),
S('Business','Hiring',['electric','mint','mono','ocean'],['arrow','chevron','dots'],[
 ['We are hiring','Join our growing team','Looking for curious people who love what they do.','Apply now','Send your CV to jobs@yourbrand.com',['Graphic designer','Sales executive','Customer support'],['3','Open roles']],
 ['Careers','Your next role starts here','Good people, real projects and room to grow.','See open roles','Full time \u00b7 On site and remote',['Flexible hours','Learning budget','Health cover'],['12','People and counting']],
 ['Now hiring','Designer wanted','Bring your ideas, your taste and your favourite fonts.','Send portfolio','Apply by 30 June',['2+ years experience','Strong portfolio','Team player'],['1','Seat left']]]),
S('Business','Product launch',['night','electric','lavender','mono'],['sparkle','star','hexagon'],[
 ['Introducing','Meet the all-new one','Lighter, faster and made for the way you work every day.','Shop now','Available from today',['Lighter build','Longer battery','Two new colours'],['2.0','The new version']],
 ['New arrival','Made to stand out','Designed with care and built to last for years.','Pre-order now','Launch day \u00b7 15 August',['Premium finish','Easy setup','One year warranty'],['15','Days to launch']],
 ['Just launched','Say hello to something new','The product you asked for is finally here.','Try it today','Now in stores and online',['Simple to use','Fresh design','Great value'],['01','First edition']]]),
S('Business','Sale & offers',['sunny','cinema','pastel','electric'],['sunburst','star','confetti'],[
 ['Limited time','Big season sale','Our best prices of the year on everything you love.','Shop the sale','Ends Sunday midnight',['Up to half off','Free delivery','Easy returns'],['50%','Off on selected items']],
 ['Flash sale','Only this weekend','Grab your favourites before they are gone.','Grab the deal','Saturday and Sunday only',['Top picks','New styles','Gift ideas'],['48','Hours only']],
 ['Special offer','Buy one, get one','Bring a friend and share the good stuff.','Claim offer','In store and online',['On all drinks','Every Friday','No coupon needed'],['1+1','This week']]]),
S('Business','Testimonial',['cream','blush','forest','ocean'],['sparkle','dots','arc'],[
 ['Happy customers','\u201cThey made the whole process feel easy.\u201d','Riya S. \u00b7 Pune','Read more reviews','Rated by our customers',['Quick replies','Honest advice','On time'],['4.9','Average rating']],
 ['What people say','\u201cFriendly team and lovely work.\u201d','Arjun M. \u00b7 Bengaluru','See all stories','From our review page',['Great service','Fair price','Would return'],['500+','Kind reviews']],
 ['Client love','\u201cBest decision we made this year.\u201d','Neha and Karan \u00b7 Delhi','Share your story','Thank you for trusting us',['Clear plan','Great result','Kind people'],['100%','Would recommend']]]),
S('Business','Tips & how-to',['mint','ocean','lavender','retro'],['dots','chevron','grid'],[
 ['Quick tips','Three ways to save time every day','Small habits that make a big difference.','Save this post','Swipe for more ideas',['Plan the night before','Batch small tasks','Say no more often'],['3','Easy tips']],
 ['How to','Get started in four steps','A simple guide for beginners.','Try it now','Beginner friendly',['Pick a goal','Make a plan','Start small','Track progress'],['4','Simple steps']],
 ['Did you know','A little habit that changes a lot','Five minutes a day is enough to begin.','Learn more','Tip of the week',['Start today','Keep it small','Repeat daily'],['5','Minutes a day']]]),
S('Business','Quote',['cream','midnight','blush','forest'],['sparkle','arc','dots'],[
 ['Words to keep','\u201cDo small things with great care.\u201d','Shared by our team','Share this','Monday thoughts',['Care','Craft','Patience'],['1','Thought for today']],
 ['Daily quote','\u201cStart where you are. Use what you have.\u201d','A reminder for the week','Pass it on','Weekly note',['Begin','Use','Do'],['7','Days to try it']],
 ['Our belief','\u201cGood work speaks softly and lasts long.\u201d','What we stand for','Read our story','Since day one',['Honesty','Quality','Kindness'],['1','Promise']]]),
S('Business','Thank you & milestone',['sunny','lavender','royal','mint'],['confetti','star','sparkle'],[
 ['Thank you','We just turned five','Five years of your support, smiles and stories.','Celebrate with us','2021 to 2026',['First shop','New city','Our own app'],['5','Years together']],
 ['Milestone','10,000 happy customers','We could not have done it without you.','Read our journey','Thank you, everyone',['Started small','Grew together','Just beginning'],['10K','Thank yous']],
 ['Grateful','You made this happen','A big thank you to our community.','Join the party','Saturday \u00b7 6 pm',['Music','Snacks','Surprises'],['100K','Followers']]]),
S('Business','Coming soon',['night','midnight','lavender','cinema'],['sparkle','ring','dots'],[
 ['Coming soon','Something exciting is almost here','Stay close. The wait is nearly over.','Get notified','Launching next month',['New look','New range','New you'],['07','Days to go']],
 ['Save the date','Opening soon near you','A new place to meet, eat and relax.','Follow for updates','Grand opening \u00b7 12 July',['Opening offers','Live music','Free tasting'],['12.07','Opening day']],
 ['Stay tuned','Big things are coming','We have been working on something special.','Join the waitlist','Sign up early',['Early access','Members price','First look'],['?','Guess what']]]),
S('Business','Webinar & workshop',['ocean','electric','lavender','chalk'],['hexagon','dots','grid'],[
 ['Free webinar','Grow your small business online','A live session with simple, practical steps.','Register free','Thursday \u00b7 7 pm \u00b7 Online',['Find your audience','Post with purpose','Measure what works'],['60','Minutes, live']],
 ['Workshop','Learn the basics of design','Hands-on, friendly and open to all levels.','Book a seat','Saturday \u00b7 11 am \u00b7 Studio 4',['Colour','Type','Layout'],['20','Seats only']],
 ['Masterclass','Speak with confidence','Practical tips from a trained speaker.','Save my spot','Online \u00b7 Free to join',['Prepare well','Tell a story','Handle questions'],['3','Key lessons']]]),
// Food & drink
S('Food & drink','Restaurant',['cream','cinema','earth','chalk'],['leaf','blob','sparkle'],[
 ['Now serving','Slow-cooked, served hot','Recipes from our kitchen, made fresh every day.','Book a table','Open daily \u00b7 12 pm to 11 pm',['Paneer tikka','Dal makhani','Butter naan','Gulab jamun'],['\u20b9299','Thali of the day']],
 ['Chef special','A taste of home','Family recipes with a little twist.','Order now','Dine in \u00b7 Takeaway \u00b7 Delivery',['Biryani','Kebabs','Kulfi'],['3','Course dinner']],
 ['Weekend brunch','Long table, good food','Bring everyone. We will bring the food.','Reserve now','Saturday and Sunday \u00b7 11 am',['Fresh juices','Hot parathas','Sweet treats'],['11am','Brunch starts']]]),
S('Food & drink','Caf\u00e9 & bakery',['peach','blush','retro','mint'],['blob','heart','dots'],[
 ['Fresh today','Warm bread, slow mornings','Baked at sunrise in small batches.','Visit us','Open from 8 am',['Sourdough','Croissant','Banana cake','Filter coffee'],['8am','Ovens on']],
 ['New on the menu','Cold coffee season','Smooth, chilled and just sweet enough.','Try it today','At all our caf\u00e9s',['Classic cold brew','Hazelnut','Vietnamese style'],['\u20b9149','Starting at']],
 ['Sweet treats','Cakes made to order','For birthdays, small wins and Tuesdays.','Order a cake','Order 24 hours ahead',['Chocolate truffle','Red velvet','Fresh fruit'],['24h','Notice needed']]]),
S('Food & drink','Food delivery',['sunny','cinema','peach','electric'],['arrow','sunburst','blob'],[
 ['Order in','Hot food at your door','Fresh from our kitchen in 30 minutes.','Order now','Free delivery over \u20b9299',['Burgers','Wraps','Loaded fries'],['30','Minute delivery']],
 ['Late night','Hungry at midnight?','We deliver till 2 am, every night.','Order now','Call or order online',['Midnight combos','Desserts','Cold drinks'],['2am','Last order']],
 ['Combo deal','Meal for two','Two mains, one side and two drinks.','Get the combo','This week only',['Two mains','One side','Two drinks'],['\u20b9499','For two']]]),
// Shops & fashion
S('Shops & fashion','Fashion',['mono','blush','cinema','cream'],['sparkle','arc','dots'],[
 ['New collection','The summer edit','Light fabrics, easy fits and colours of the season.','Shop the edit','Online and in store',['Linen shirts','Wide trousers','Easy dresses'],['24','New styles']],
 ['Lookbook','Dress for the moment','Pieces you will wear again and again.','Explore','Autumn 2026',['Layer up','Mix prints','Keep it easy'],['06','Looks']],
 ['Just dropped','Made to move with you','Comfort first, style always.','Shop now','Free size exchange',['Cotton blend','Relaxed fit','Five colours'],['5','Colours']]]),
S('Shops & fashion','Beauty & salon',['blush','pastel','lavender','cream'],['sparkle','heart','leaf'],[
 ['Glow up','Your self-care day','Hair, skin and nails by people who care.','Book now','Open 10 am to 8 pm',['Hair spa','Facial','Manicure'],['20%','Off first visit']],
 ['Bridal season','Look and feel your best','Trial sessions now open for the season.','Book a trial','By appointment only',['Bridal makeup','Hair styling','Mehendi'],['3','Session package']],
 ['New service','Skin that feels new','Gentle treatments for every skin type.','Know more','Consultation is free',['Hydra facial','Clean-up','Skin check'],['45','Minute session']]]),
S('Shops & fashion','Jewellery',['midnight','blush','royal','cream'],['sparkle','diamond','crown'],[
 ['New arrivals','Made to be treasured','Handcrafted pieces for every special day.','View collection','Visit our store',['Rings','Earrings','Necklaces'],['22K','Gold']],
 ['Festive edit','Light, lovely, timeless','Designs you will pass on with pride.','Shop now','Free gift wrap',['Temple work','Kundan','Everyday gold'],['01','Of a kind']],
 ['Bridal','For the big day','Sets made with care, fitted for you.','Book a visit','By appointment',['Bridal sets','Custom fit','Lifetime polish'],['100+','Designs']]]),
S('Shops & fashion','Home & decor',['earth','forest','cream','retro'],['leaf','arch','blob'],[
 ['Home edit','Make room for calm','Natural textures for slow, cosy homes.','Shop home','New pieces weekly',['Cotton throws','Clay vases','Cane lamps'],['30+','New pieces']],
 ['Refresh','A brighter corner','Small changes that make a room feel new.','See ideas','Styling help is free',['Add plants','Layer textiles','Warm light'],['3','Easy changes']],
 ['Handmade','Crafted by local makers','Every piece tells a story.','Meet the makers','Fair prices, fair pay',['Pottery','Weaving','Woodwork'],['12','Artisans']]]),
// Services
S('Services','Real estate',['ocean','midnight','forest','mono'],['arch','grid','hexagon'],[
 ['Just listed','Bright 3 BHK with a view','Corner flat with balcony and covered parking.','Book a visit','Baner, Pune \u00b7 Ready to move',['3 bedrooms','2 balconies','Gym and pool'],['1,450','Sq ft']],
 ['Open house','Come and see your next home','Tour the flat, meet the builder and ask anything.','Register visit','Sunday \u00b7 10 am to 4 pm',['Guided tour','Floor plans','Home loan help'],['24','Homes left']],
 ['New project','Homes near the lake','Calm streets, green spaces and good schools nearby.','Get brochure','Phase 2 \u00b7 Bookings open',['2 and 3 BHK','Club house','Kids park'],['2028','Possession']]]),
S('Services','Fitness & gym',['cinema','electric','night','sunny'],['chevron','arrow','line'],[
 ['Start today','Stronger every week','Coach-led workouts for every level.','Join now','First class free',['Strength','HIIT','Mobility'],['30','Day challenge']],
 ['New batch','Morning boot camp','Start your day with energy and good people.','Book a spot','Mon to Fri \u00b7 6 am',['Warm-up','Circuit','Cool-down'],['45','Minutes']],
 ['Transformation','Show up for yourself','Small steps, big change.','Get a plan','Personal training available',['Train','Eat well','Rest'],['12','Week plan']]]),
S('Services','Yoga & wellness',['forest','mint','blush','earth'],['leaf','arc','blob'],[
 ['Breathe','Find your calm','Gentle classes for body and mind.','Book a class','Daily \u00b7 7 am and 6 pm',['Hatha','Pranayama','Meditation'],['60','Minute class']],
 ['Retreat','A weekend to slow down','Yoga, simple food and quiet mornings.','Reserve now','Lonavala \u00b7 2 nights',['Sunrise yoga','Nature walk','Sound bath'],['2','Nights']],
 ['Wellness','Small rituals, big change','Start your day with five calm minutes.','Try it free','Guided sessions online',['Stretch','Breathe','Reflect'],['5','Minutes a day']]]),
S('Services','Healthcare & clinic',['ocean','mint','forest','lavender'],['cross','heart','dots'],[
 ['Health check','Your yearly check-up','Simple tests, clear answers, caring doctors.','Book a test','Home sample pickup',['Blood tests','ECG','Doctor consult'],['60+','Tests included']],
 ['Clinic hours','We are here for you','Walk in or book ahead with our doctors.','Book appointment','Mon to Sat \u00b7 9 am to 8 pm',['General physician','Dentist','Child care'],['8','Specialists']],
 ['Awareness','Drink more water','Small daily habits for a healthier you.','Learn more','Health tip of the week',['8 glasses a day','Less sugar','Daily walk'],['8','Glasses a day']]]),
S('Services','Education & coaching',['chalk','ocean','lavender','sunny'],['grid','dots','star'],[
 ['Admissions open','Learn from the best teachers','Small batches, personal attention and weekly tests.','Enroll now','New batch from 1 June',['Maths','Science','English'],['20','Students per batch']],
 ['Free demo','Try a class before you join','Meet the teacher and see how we teach.','Book demo','Online and offline',['Live classes','Notes','Doubt sessions'],['1','Free class']],
 ['Results','Proud of our students','Hard work, good guidance and steady practice.','See results','Class of 2026',['Top scores','Steady growth','Happy parents'],['95%','Top score']]]),
S('Services','Travel',['ocean','retro','sunny','forest'],['wave-line','arc','sparkle'],[
 ['Travel deal','Escape to the hills','Cool air, warm tea and mountain views.','Book trip','5 days \u00b7 Shimla and Manali',['Hotel stay','Breakfast','Sightseeing'],['5D','4 nights']],
 ['Weekend getaway','Beach, sun and slow days','Pack light. We have planned the rest.','Plan my trip','Goa \u00b7 Every weekend',['Sea-view stay','Water sports','Sunset cruise'],['3','Day trip']],
 ['Explore','See the world with us','Group tours with friendly guides.','View tours','New dates every month',['Small groups','Local guides','All planned'],['20+','Destinations']]]),
S('Services','Photography',['mono','cinema','cream','midnight'],['ring','bracket','dots'],[
 ['Book a shoot','Moments worth keeping','Portraits, events and family photos.','Check dates','Studio and outdoor',['Portraits','Pre-wedding','Events'],['50','Edited photos']],
 ['Mini sessions','Family photo day','Twenty minutes, one location, lovely memories.','Book a slot','Sunday \u00b7 City park',['20 minutes','10 photos','Online gallery'],['20','Minute session']],
 ['Portfolio','Light, story, feeling','A look at some of our favourite work.','See the gallery','Shot in 2026',['People','Places','Details'],['300+','Shoots']]]),
S('Services','Wedding & invitation',['blush','royal','midnight','cream'],['heart','sparkle','marigold'],[
 ['Together with their families','Ananya & Rohan','Invite you to celebrate their wedding.','RSVP','Saturday, 14 February \u00b7 Jaipur',['Mehendi','Sangeet','Wedding'],['14','February']],
 ['Save the date','We are getting married','Mark your calendar, more details soon.','Save the date','November 2026 \u00b7 Udaipur',['Haldi','Pheras','Reception'],['21.11','The big day']],
 ['You are invited','A night of love and laughter','Join us for dinner, music and dancing.','Count me in','Reception \u00b7 7 pm onwards',['Dinner','Music','Dancing'],['7pm','Onwards']]]),
S('Services','Tech & apps',['night','electric','lavender','ocean'],['hexagon','grid','dots'],[
 ['New feature','Work faster with smart search','Find any file in seconds, wherever it lives.','Try it free','Available on web and mobile',['Search everything','Save filters','Share results'],['10x','Faster search']],
 ['Download now','Your day, in one app','Tasks, notes and reminders, all together.','Get the app','Free on Android and iOS',['Tasks','Notes','Reminders'],['4.8','App rating']],
 ['Update','Dark mode is here','Easier on the eyes, day and night.','Update now','Version 3.2',['Dark mode','New icons','Faster start'],['3.2','New version']]]),
// Festivals & days
S('Festivals & days','Diwali',['royal','midnight','sunny','retro'],['diya','marigold','festival-burst','mango-toran'],[
 ['Festival of lights','Happy Diwali','May your home shine with joy, light and sweets.','Send wishes','From all of us at your brand',['Light','Sweets','Family'],['5','Days of joy']],
 ['Shubh Deepavali','Light up every corner','Wishing you warmth, wealth of smiles and peace.','Share the joy','Celebrate together',['Diyas','Rangoli','Mithai'],['01','Festival of light']],
 ['Diwali offer','Festive gifts for everyone','Special hampers for family, friends and teams.','Shop gifts','Order before 28 October',['Sweet boxes','Dry fruits','Diya sets'],['20%','Festive off']]]),
S('Festivals & days','Holi',['pastel','sunny','electric','lavender'],['confetti','blob','sparkle'],[
 ['Happy Holi','Let the colours fly','Play safe, play kind and have the best time.','Share wishes','Wishing you a colourful year',['Colours','Gujiya','Music'],['1','Day of colour']],
 ['Holi party','Colour, music, thandai','Join us for a bright afternoon with friends.','Get passes','Sunday \u00b7 11 am onwards',['Organic colours','DJ','Food stalls'],['11am','Party starts']],
 ['Holi special','Sweet and bright','Fresh gujiya and thandai, made today.','Order now','Limited batches',['Gujiya','Thandai','Malpua'],['\u20b9199','Holi box']]]),
S('Festivals & days','Eid',['midnight','forest','royal','mint'],['star','sparkle','arch'],[
 ['Eid Mubarak','Peace, joy and togetherness','Wishing you and your family a blessed Eid.','Share wishes','From all of us',['Prayer','Family','Feast'],['1','Blessed day']],
 ['Eid special','Sweet sheer khurma','Festive treats made with love.','Order now','Pre-order for Eid',['Sheer khurma','Biryani','Kebabs'],['3','Day feast']],
 ['Celebrate','A season of kindness','May this Eid bring light to every home.','Send greetings','Eid ul-Fitr 2027',['Give','Share','Smile'],['30','Days of Ramadan']]]),
S('Festivals & days','Christmas',['cinema','forest','midnight','cream'],['star','sparkle','confetti'],[
 ['Merry Christmas','Joy to your home','Warm wishes for a cosy, happy season.','Share wishes','From our family to yours',['Lights','Gifts','Cake'],['25','December']],
 ['Christmas sale','Gifts for everyone','Wrapped with love, priced with care.','Shop gifts','Till 25 December',['Gift sets','Plum cake','Candles'],['30%','Off gifts']],
 ['Season greetings','Peace, love and plum cake','Celebrate the season with good food and friends.','Join us','Christmas Eve \u00b7 7 pm',['Carols','Dinner','Secret Santa'],['24','Dec, 7 pm']]]),
S('Festivals & days','New Year',['night','midnight','electric','cinema'],['confetti','sparkle','star'],[
 ['Hello 2027','Happy New Year','New days, new goals, same great people.','Share wishes','Wishing you a wonderful year',['Dream','Plan','Do'],['2027','New year']],
 ['Countdown party','Ring in the new year','Music, food and fireworks at midnight.','Get passes','31 December \u00b7 9 pm onwards',['Live DJ','Dinner','Fireworks'],['12','Midnight']],
 ['New year, new you','Make this year count','Start with one small goal today.','Start now','Resolutions made easy',['Read more','Move daily','Sleep well'],['365','New days']]]),
S('Festivals & days','Independence Day',['cream','ocean','mono','forest'],['star','wave-line','sunburst'],[
 ['15 August','Happy Independence Day','Proud of our past, hopeful for our future.','Share wishes','Jai Hind',['Freedom','Unity','Pride'],['80','Years of freedom']],
 ['Freedom sale','Celebrate with savings','Special prices this Independence Day weekend.','Shop now','15 to 17 August',['Home','Fashion','Gadgets'],['15%','Off everything']],
 ['Jai Hind','Unity in diversity','Celebrating the people who make our country.','Share the pride','Independence Day 2026',['Many languages','One nation','One heart'],['1','Nation']]]),
S('Festivals & days','Raksha Bandhan',['pastel','royal','peach','blush'],['heart','sparkle','marigold'],[
 ['Happy Rakhi','A bond like no other','Celebrating brothers, sisters and every bit of love.','Share wishes','Raksha Bandhan 2026',['Rakhi','Sweets','Gifts'],['1','Thread of love']],
 ['Rakhi gifts','Gifts they will love','Hampers and rakhis delivered across India.','Shop now','Order by 25 August',['Rakhi sets','Chocolates','Hampers'],['\u20b9399','Gift box']],
 ['Raksha Bandhan','Always there for you','Promises that last a lifetime.','Send love','With love, always',['Protect','Care','Cherish'],['\u221e','Love']]]),
S('Festivals & days','Ganesh Chaturthi',['sunny','royal','peach','retro'],['marigold','mango-toran','sparkle'],[
 ['Ganpati Bappa Morya','Happy Ganesh Chaturthi','May Bappa remove every obstacle from your path.','Share wishes','With devotion and joy',['Modak','Aarti','Family'],['10','Days of festival']],
 ['Festive special','Fresh modak, made daily','Steamed and fried, with jaggery and coconut.','Order now','Pre-order for Chaturthi',['Ukadiche modak','Fried modak','Laddoo'],['21','Modak box']],
 ['Eco Ganesh','Celebrate the green way','Clay idols and natural colours for a cleaner festival.','Order an idol','Book before 1 September',['Clay idol','Natural colour','Home immersion'],['100%','Clay']]]),
S('Festivals & days','Navratri & Durga Puja',['royal','cinema','sunny','retro'],['marigold','sparkle','festival-burst'],[
 ['Shubh Navratri','Nine nights of dance and devotion','May the goddess bless you with strength and joy.','Share wishes','Navratri 2026',['Garba','Dandiya','Aarti'],['9','Nights']],
 ['Garba night','Dance till late','Live dhol, colourful lights and great food.','Get passes','Every night \u00b7 8 pm',['Live dhol','Food stalls','Best dressed prize'],['8pm','Every night']],
 ['Shubho Bijoya','Happy Durga Puja','Wishing you joy, sweets and good company.','Share wishes','Durga Puja 2026',['Pandal hopping','Bhog','Dhunuchi'],['5','Days of Pujo']]]),
S('Festivals & days',"Valentine's Day",['blush','pastel','cinema','peach'],['heart','sparkle','confetti'],[
 ["Valentine's Day",'Love is in the air','Celebrate the people who make life sweet.','Share the love','14 February',['Flowers','Chocolates','Dinner'],['14','February']],
 ["Valentine's special",'Dinner for two','Candle light, good food and a sweet surprise.','Book a table','14 February \u00b7 7 pm onwards',['Three courses','Live music','Dessert'],['2','Seats per table']],
 ['Gift ideas','Say it with something sweet','Handpicked gifts for your favourite person.','Shop gifts','Same-day delivery',['Roses','Cakes','Keepsakes'],['50+','Gift ideas']]]),
S('Festivals & days',"Mother's Day",['blush','peach','cream','lavender'],['heart','leaf','sparkle'],[
 ["Mother's Day",'Thank you, Maa','For every hug, every meal and every lesson.','Share wishes','Celebrating mothers everywhere',['Love','Care','Strength'],['1','Superhero']],
 ['Gift for mom','Spoil her a little','Thoughtful gifts she will truly love.','Shop now','Order by 9 May',['Spa day','Flowers','Handwritten card'],['20%','Off gifts']],
 ['Brunch','Take mom out','A special brunch with her favourite dishes.','Book now','Sunday \u00b7 11 am',['Fresh juices','Pancakes','Dessert'],['11am','Brunch']]]),
S('Festivals & days','Birthday',['sunny','pastel','lavender','electric'],['confetti','star','sparkle'],[
 ['Happy birthday','Another year of awesome','Wishing you laughs, cake and big dreams.','Send wishes','Today is your day',['Cake','Candles','Wishes'],['25','Years young']],
 ["You're invited",'Party time','Come for cake, games and good music.','RSVP','Saturday \u00b7 5 pm \u00b7 Our place',['Cake','Games','Music'],['5pm','Party starts']],
 ['Birthday wishes','Make a wish','May all your dreams come true this year.','Share','With love from all of us',['Wish','Blow','Celebrate'],['1','Big day']]]),
// Creators
S('Creators','Motivation',['mono','night','cream','sunny'],['line','arrow','dots'],[
 ['Monday reminder','Small steps still move you forward','Progress over perfection, every single day.','Save this','Share with a friend',['Show up','Keep going','Rest well'],['1%','Better daily']],
 ['Mindset','Done is better than perfect','Start messy. Fix it as you go.','Share this','Weekly reminder',['Start','Learn','Improve'],['0','Excuses']],
 ['Keep going','You are closer than you think','Every expert was once a beginner.','Save for later','For the hard days',['Breathe','Focus','Begin'],['100','Days of trying']]]),
S('Creators','Podcast',['night','retro','lavender','cinema'],['ring','wave-line','dots'],[
 ['New episode','How to build a brand people love','A long talk on trust, taste and patience.','Listen now','Episode 42 \u00b7 45 minutes',['Find your voice','Be consistent','Earn trust'],['42','Episode']],
 ['On the mic','Stories from small business owners','Real people. Real wins. Real mistakes.','Listen now','New episodes every Friday',['Starting out','Hard days','Big wins'],['Ep 12','This week']],
 ['Guest episode','A chat with a founder','What she learned building a company from scratch.','Hit play','On all podcast apps',['Early days','Hiring','Growth'],['60','Minutes']]]),
S('Creators','YouTube & new video',['cinema','electric','sunny','night'],['triangle','arrow','sparkle'],[
 ['New video','I tried this for 30 days','Here is what happened, the good and the bad.','Watch now','Link in bio',['The plan','The struggle','The result'],['30','Days']],
 ['Out now','Studio tour 2026','A look at where all the videos are made.','Watch now','New video every Sunday',['Desk setup','Camera gear','Favourite corner'],['15','Minutes']],
 ['Episode 5','Beginner guide to editing','Everything I wish I knew when I started.','Watch now','Free tutorial',['Cuts','Music','Colour'],['05','Episode']]]),
S('Creators','Giveaway & contest',['sunny','pastel','electric','mint'],['confetti','star','sunburst'],[
 ['Giveaway','Win a festive hamper','Follow, like and tag two friends to enter.','Enter now','Winner announced Friday',['Follow us','Like this post','Tag two friends'],['3','Winners']],
 ['Contest','Show us your best photo','Share your shot with our hashtag to win.','Join contest','Ends 30 June',['Take a photo','Add our tag','Post it'],['\u20b95,000','Prize']],
 ['Winner','Congratulations to our winners','Thank you to everyone who took part.','See winners','Next giveaway soon',['Winner one','Winner two','Winner three'],['1,200','Entries']]]),
S('Creators','Poll & Q&A',['lavender','mint','ocean','peach'],['dots','sparkle','arc'],[
 ['Your turn','Tea or coffee?','Tell us in the comments. We are counting.','Comment below','Results on Friday',['Team tea','Team coffee','Both, please'],['2','Choices']],
 ['Ask me anything','Questions about starting out?','Drop them below and I will answer every one.','Ask now','Live answers on Sunday',['Tools','Money','Time'],['?','Your question']],
 ['This or that','Mountains or beaches?','Pick one and tell us why.','Vote now','Weekend poll',['Mountains','Beaches','Both'],['50/50','So far']]]),
S('Creators','Music & nightlife',['night','cinema','electric','midnight'],['wave-line','ring','sparkle'],[
 ['Live tonight','Saturday night sessions','Good music, cold drinks and great company.','Get passes','Saturday \u00b7 9 pm \u00b7 The Hall',['Live band','DJ set','Open mic'],['9pm','Doors open']],
 ['New single','Out on all platforms','A song about summer nights and old friends.','Listen now','Stream today',['Spotify','YouTube','Apple Music'],['03:42','Run time']],
 ['Open mic','Bring your voice','Sing, play or read. Everyone is welcome.','Sign up','Every Thursday \u00b7 7 pm',['Music','Poetry','Comedy'],['10','Minute slots']]]),
// Causes
S('Causes','Non-profit & cause',['forest','earth','ocean','sunny'],['heart','leaf','sparkle'],[
 ['Join us','Plant a tree this weekend','Together we can make our city greener.','Volunteer','Sunday \u00b7 7 am \u00b7 City park',['Bring water','Wear comfy shoes','Bring a friend'],['1,000','Trees to plant']],
 ['Donate','Every meal matters','Help us feed families in need this month.','Donate now','Every rupee reaches them',['Meals','School kits','Medicine'],['\u20b950','Feeds one child']],
 ['Awareness','Save water, save tomorrow','Small changes at home make a real difference.','Take the pledge','World Water Day',['Fix leaks','Shorter showers','Reuse water'],['20L','Saved a day']]])
];

// ---------- Layout kit ----------
const W=1200,M=80;
function kit(sec,th,copy,assets,id){
 const L=[];let n=0;
 const shape=(kind,x,y,w,h,color,extra={})=>{const l=C.layer('shape',{shape:kind,x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h),color,...extra,name:extra.name||kind});L.push(l);return l;};
 const roles={
  kicker:{font:th.body,weight:700,size:28,min:20,lines:1,color:th.accent,gap:22,caps:true},
  title:{font:th.display,weight:th.dw,size:104,min:40,lines:4,color:th.ink,gap:30,italic:!!th.italic},
  script:{font:th.script,weight:700,size:66,min:34,lines:2,color:th.accent,gap:18},
  sub:{font:th.body,weight:400,size:35,min:24,lines:3,color:th.muted,gap:34},
  info:{font:th.body,weight:600,size:29,min:21,lines:2,color:th.ink,gap:24},
  number:{font:th.display,weight:th.dw,size:230,min:60,lines:1,color:th.accent,gap:10},
  label:{font:th.body,weight:600,size:28,min:20,lines:2,color:th.ink,gap:30},
  item:{font:th.body,weight:600,size:30,min:20,lines:2,color:th.ink,gap:18}
 };
 const caps=(role,text)=>role==='kicker'&&th.caps?text.toUpperCase():text;
 // Largest size at which the text fits in w with at most `lines` lines. Measured a little narrower so real fonts never spill.
 function measure(role,text,w,o={}){const r={...roles[role],...o};text=caps(role,text);let size=r.size,lines=1;for(;size>=r.min;size-=2){lines=C.wrappedLines({type:'text',text,font:r.font,weight:r.weight,size,w:w*.97,italic:r.italic}).length;if(lines<=r.lines)break;}size=Math.max(size,r.min);lines=C.wrappedLines({type:'text',text,font:r.font,weight:r.weight,size,w:w*.97,italic:r.italic}).length;return {...r,text,size,lines,h:Math.ceil(lines*size*1.22)+4,w};}
 function put(m,x,y,align='left',extra={}){const t=C.text(m.text,Math.round(x),Math.round(y),m.size,m.color,{w:Math.round(m.w),h:m.h,font:m.font,weight:m.weight,align,name:(extra.name||m.text.split('\n')[0]).slice(0,40),...(m.italic?{italic:true}:{}),...extra});L.push(t);return t;}
 const text=(role,str,x,y,w,align='left',o={})=>{const m=measure(role,str,w,o.o||{});if(o.color)m.color=o.color;put(m,x,y,align,o.extra||{});return m;};
 function pill(str,x,y,o={}){const size=o.size||28,font=th.body,weight=700;const tw=Math.min(o.max||560,(C.measureTextWidth?C.measureTextWidth(str,{font,weight,size}):str.length*size*.6)*1.08);const w=Math.round(tw+size*2.4),h=Math.round(size*2.6);const px=o.align==='center'?x-w/2:o.align==='right'?x-w:x;shape('rounded',px,y,w,h,o.color||th.accent,{radius:h/2,name:'Button'});L.push(C.text(str,Math.round(px),Math.round(y+(h-size*1.22)/2),size,o.textColor||th.onAccent,{w,h:Math.ceil(size*1.22)+4,font,weight,align:'center',name:str}));return {w,h};}
 function photo(kind,x,y,w,h,o={}){const s=shape(kind,x,y,w,h,o.color||th.photo,{name:'Photo frame',...(o.radius!=null?{radius:o.radius}:{}),...(o.rotation?{rotation:o.rotation}:{})});if(assets&&assets.photo){L.push(C.layer('image',{name:'Photo',src:assets.photo,x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h),rotation:o.rotation||0}));}else if(!o.quiet){const size=Math.max(18,Math.min(26,w/14));L.push(C.text('Add your photo',Math.round(x+w*.1),Math.round(y+h/2-size*.6),Math.round(size),mix(th.photo,th.ink,.45),{w:Math.round(w*.8),h:Math.ceil(size*1.22)+4,font:th.body,weight:600,align:'center',name:'Photo hint',rotation:o.rotation||0}));}return s;}
 // A column of blocks that shrinks the title until everything fits in the box.
 function stack(blocks,box,o={}){const align=o.align||'left';let k=1,ms,total;for(let pass=0;pass<14;pass++){ms=blocks.map(b=>{if(b.role==='cta')return {cta:b.text,h:73,gap:0};if(b.role==='rule')return {rule:true,h:6,gap:b.gap??30};const base=roles[b.role],big=b.size||base.size;const m=measure(b.role,b.text,b.w||box.w,{...b.o,size:Math.max(base.min,Math.round(big*(['title','number','script'].includes(b.role)?k:Math.max(.8,k))))});if(b.color)m.color=b.color;if(b.gap!=null)m.gap=b.gap;return m;});total=ms.reduce((a,m,i)=>a+m.h+(i<ms.length-1?m.gap:0),0);if(total<=box.h)break;k-=.07;}let y=o.valign==='bottom'?box.y+box.h-total:o.valign==='center'?box.y+(box.h-total)/2:box.y;const ax=align==='center'?box.x+box.w/2:align==='right'?box.x+box.w:box.x;const out=[];ms.forEach((m,i)=>{if(m.cta){pill(m.cta,ax,y,{align,...(blocks[i].o||{})});}else if(m.rule){const rw=blocks[i].w||120;shape('rectangle',align==='center'?ax-rw/2:align==='right'?ax-rw:ax,y,rw,6,blocks[i].color||th.accent,{name:'Accent line'});}else{const bw=blocks[i].w||box.w;put(m,align==='center'?box.x+(box.w-bw)/2:align==='right'?box.x+box.w-bw:box.x,y,align,blocks[i].extra||{});}out.push({y,h:m.h});y+=m.h+m.gap;});return {top:out[0]?.y??box.y,bottom:y,total};}
 function footer(o={}){const y=o.y||1108,color=o.color||th.ink,muted=o.muted||th.muted;if(o.line!==false)shape('rectangle',M,y-28,W-2*M,2,o.lineColor||mix(th.bg,th.ink,.18),{name:'Footer line'});if(assets&&assets.logo)L.push(C.layer('image',{name:'Company logo',src:assets.logo,x:M,y:y-8,w:170,h:56}));else L.push(C.text('Your brand',M,y,25,color,{w:420,h:35,font:th.body,weight:800,name:'Brand name'}));L.push(C.text('@yourbrand',W-M-420,y,25,muted,{w:420,h:35,font:th.body,weight:500,align:'right',name:'Handle'}));}
 const deco=(i,x,y,w,h,color,extra={})=>shape(sec.deco[i%sec.deco.length],x,y,w,h,color,{name:'Decoration',...extra});
 const [kicker,title,sub,cta,info,items,num]=copy;
 return {L,th,sec,shape,text,measure,put,pill,photo,stack,footer,deco,kicker,title,sub,cta,info,items,num,mix,W,M};
}

// ---------- 24 layouts ----------
const LAYOUTS=[
['Big type',k=>{const {th}=k;k.shape('rectangle',0,0,W,14,th.accent,{name:'Top bar'});k.text('kicker',k.kicker,M,130,700);k.deco(0,960,100,150,150,th.accent,{opacity:.9});k.stack([{role:'title',text:k.title,size:150,o:{lines:4}},{role:'sub',text:k.sub,w:820},{role:'cta',text:k.cta}],{x:M,y:280,w:W-2*M,h:760},{valign:'bottom'});k.footer();}],
['Photo right',k=>{const {th}=k;k.photo('rectangle',620,0,580,1200,{});k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:108},{role:'sub',text:k.sub},{role:'info',text:k.info},{role:'cta',text:k.cta}],{x:M,y:170,w:480,h:840},{valign:'center'});k.text('kicker','Your brand',M,90,400,'left',{color:th.ink,extra:{name:'Brand name'}});}],
['Photo left arch',k=>{const {th}=k;k.shape('rectangle',0,0,560,1200,th.soft,{name:'Panel'});k.photo('arch',90,150,380,560,{});k.deco(1,380,640,150,150,th.accent);k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:84},{role:'sub',text:k.sub},{role:'cta',text:k.cta}],{x:620,y:160,w:500,h:860},{valign:'center'});k.text('info',k.info,90,800,400,'left',{o:{lines:3}});k.footer({line:false});}],
['Arch window',k=>{const {th}=k;k.photo('arch',330,90,540,540,{});k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:80,o:{lines:2}},{role:'sub',text:k.sub,w:820,o:{lines:2}},{role:'cta',text:k.cta}],{x:M,y:680,w:W-2*M,h:370},{align:'center',valign:'center'});k.deco(0,150,200,90,90,th.accent);k.deco(2,960,420,90,90,th.accent);k.footer({line:false,y:1120});}],
['Circle photo',k=>{const {th}=k;k.shape('ring',560,40,620,620,th.accent,{name:'Ring',opacity:.9});k.photo('circle',610,90,520,520,{});k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:96,o:{lines:3}},{role:'sub',text:k.sub,w:760,o:{lines:2}},{role:'cta',text:k.cta}],{x:M,y:690,w:W-2*M,h:360},{valign:'bottom'});k.text('kicker','Your brand',M,90,400,'left',{color:th.ink,extra:{name:'Brand name'}});}],
['Framed',k=>{const {th}=k;k.shape('rectangle',50,50,1100,1100,th.bg,{name:'Frame',stroke:th.accent,strokeWidth:4});k.shape('rectangle',70,70,1060,1060,th.bg,{name:'Inner frame',stroke:k.mix(th.accent,th.bg,.45),strokeWidth:2});for(const [x,y] of [[30,30],[1110,30],[30,1110],[1110,1110]])k.shape('sparkle',x,y,60,60,th.accent,{name:'Corner'});k.stack([{role:'kicker',text:k.kicker},{role:'rule',w:90},{role:'title',text:k.title,size:116},{role:'sub',text:k.sub,w:760},{role:'info',text:k.info,w:760},{role:'cta',text:k.cta}],{x:150,y:150,w:900,h:900},{align:'center',valign:'center'});}],
['Colour block',k=>{const {th}=k;k.photo('rectangle',0,0,1200,600,{});k.shape('rectangle',0,600,1200,600,th.accent,{name:'Colour block'});k.stack([{role:'kicker',text:k.kicker,color:th.onAccent},{role:'title',text:k.title,size:84,color:th.onAccent,o:{lines:2}},{role:'sub',text:k.sub,color:k.mix(th.onAccent,th.accent,.25),w:860,o:{lines:2}}],{x:M,y:660,w:W-2*M,h:380});k.pill(k.cta,M,1060,{color:th.onAccent,textColor:th.accent});k.deco(0,1000,520,150,150,th.bg);}],
['Side stripe',k=>{const {th}=k;k.shape('rectangle',0,0,170,1200,th.accent,{name:'Side stripe'});k.text('kicker',k.kicker,-275,560,720,'center',{color:th.onAccent,o:{size:30},extra:{rotation:-90,name:'Side label'}});k.stack([{role:'title',text:k.title,size:110,o:{lines:4}},{role:'rule',w:140},{role:'sub',text:k.sub,w:760},{role:'info',text:k.info,w:760},{role:'cta',text:k.cta}],{x:250,y:120,w:870,h:880},{valign:'center'});k.footer({line:false,y:1110,lineColor:th.bg});}],
['Ticket',k=>{const {th}=k;const cy=1200*.5;k.shape('rounded',M,170,W-2*M,860,th.soft,{name:'Ticket',radius:36});k.shape('circle',M-50,cy-50,100,100,th.bg,{name:'Notch'});k.shape('circle',W-M-50,cy-50,100,100,th.bg,{name:'Notch'});k.shape('line',M+70,cy,W-2*M-140,4,th.accent,{name:'Tear line',dashArray:'14 12'});k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:86,o:{lines:2}}],{x:M+70,y:230,w:W-2*M-140,h:340},{valign:'center'});k.stack([{role:'info',text:k.info,o:{size:34}},{role:'sub',text:k.sub,o:{lines:2}},{role:'cta',text:k.cta}],{x:M+70,y:650,w:W-2*M-140,h:340},{valign:'center'});k.text('kicker','Your brand',M,90,500,'left',{color:th.ink,extra:{name:'Brand name'}});k.text('kicker','No. 0042',W-M-400,90,400,'right',{color:th.muted,extra:{name:'Ticket number'}});}],
['Sticker burst',k=>{const {th}=k;k.shape('star',680,150,440,440,th.accent,{name:'Sticker',rotation:12});k.text('number',k.num[0],720,300,360,'center',{color:th.onAccent,o:{size:110},extra:{rotation:12,name:'Sticker number'}});k.text('label',k.num[1],770,440,260,'center',{color:th.onAccent,o:{size:26,lines:2},extra:{rotation:12,name:'Sticker label'}});k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:104,w:600,o:{lines:4}}],{x:M,y:130,w:600,h:520});k.stack([{role:'sub',text:k.sub,w:820},{role:'info',text:k.info},{role:'cta',text:k.cta}],{x:M,y:700,w:W-2*M,h:340},{valign:'bottom'});k.footer();}],
['Big number',k=>{const {th}=k;k.text('kicker',k.kicker,M,120,W-2*M);k.stack([{role:'number',text:k.num[0],size:300},{role:'label',text:k.num[1],o:{size:40}}],{x:M,y:180,w:W-2*M,h:500});k.shape('rectangle',M,700,W-2*M,3,th.ink,{name:'Divider'});k.stack([{role:'title',text:k.title,size:64,o:{lines:2}},{role:'sub',text:k.sub,w:860,o:{lines:2}}],{x:M,y:740,w:W-2*M,h:300});k.footer();}],
['List card',k=>{const {th}=k;k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:80,o:{lines:2}}],{x:M,y:110,w:W-2*M,h:330});const items=k.items.slice(0,4),top=470,rowH=Math.min(130,520/items.length);k.shape('rounded',M,top-30,W-2*M,rowH*items.length+60,th.soft,{name:'Card',radius:32});items.forEach((it,i)=>{const y=top+i*rowH;k.shape('circle',M+50,y+rowH/2-28,56,56,th.accent,{name:'Bullet'});k.text('item',String(i+1),M+50,y+rowH/2-22,56,'center',{color:th.onAccent,o:{size:30,lines:1},extra:{name:'Number'}});k.text('item',it,M+140,y+rowH/2-24,W-2*M-200,'left',{o:{size:36,lines:1}});if(i<items.length-1)k.shape('rectangle',M+140,y+rowH-2,W-2*M-200,2,k.mix(th.soft,th.ink,.15),{name:'Row line'});});k.text('info',k.info,M,top+rowH*items.length+70,W-2*M);k.footer();}],
['Menu board',k=>{const {th}=k;k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:84,o:{lines:2}},{role:'rule',w:110}],{x:M,y:110,w:W-2*M,h:340},{align:'center'});const items=k.items.slice(0,4);items.forEach((it,i)=>{const y=500+i*110;k.text('item',it,M+40,y,620,'left',{o:{size:38,lines:1}});k.shape('line',M+40,y+62,W-2*M-80,3,k.mix(th.bg,th.ink,.25),{name:'Leader',dashArray:'3 10'});k.text('item',k.sec.group==='Food & drink'?['Fresh','Popular','New','Classic'][i]:String(i+1).padStart(2,'0'),W-M-340,y+4,300,'right',{color:th.accent,o:{size:28,lines:1}});});k.text('info',k.info,M,500+items.length*110+20,W-2*M,'center');k.deco(0,M,90,90,90,th.accent);k.deco(1,W-M-90,90,90,90,th.accent);k.footer();}],
['Statement',k=>{const {th}=k;const q=/^\u201c/.test(k.title);if(q)k.text('number','\u201c',M-10,30,300,'left',{color:th.accent,o:{size:260,lines:1,font:'Playfair Display',weight:700},extra:{name:'Quote mark'}});else k.deco(0,M,110,170,170,th.accent);k.stack([{role:'title',text:k.title,size:104,o:{font:q&&/^(Anton|Archivo Black)$/.test(th.display)?'Playfair Display':th.display,weight:q?600:th.dw,italic:q||!!th.italic,lines:5}},{role:'rule',w:90},{role:'info',text:k.sub},{role:'kicker',text:k.kicker}],{x:M,y:340,w:W-2*M,h:700},{valign:'center'});k.deco(1,1000,120,110,110,th.accent);k.footer();}],
['Photo grid',k=>{const {th}=k;const g=16,s=(W-2*M-g)/2;k.photo('rounded',M,90,s,330,{radius:24});k.photo('rounded',M+s+g,90,s,330,{radius:24});k.photo('rounded',M,90+330+g,s*2+g,180,{radius:24,quiet:true});k.text('kicker',k.kicker,M+40,90+330+g+70,W-2*M-80,'center',{o:{size:30},color:th.ink});k.stack([{role:'title',text:k.title,size:76,o:{lines:2}},{role:'sub',text:k.sub,w:880,o:{lines:2}},{role:'cta',text:k.cta}],{x:M,y:660,w:W-2*M,h:400},{align:'center',valign:'center'});k.footer({line:false});}],
['Diagonal band',k=>{const {th}=k;k.shape('parallelogram',-120,420,1440,330,th.accent,{name:'Band',rotation:-8});k.text('title',k.title,M+20,480,W-2*M-40,'center',{color:th.onAccent,o:{size:96,lines:2},extra:{rotation:-8}});k.stack([{role:'kicker',text:k.kicker},{role:'sub',text:k.sub,w:760,o:{lines:2}}],{x:M,y:110,w:W-2*M,h:270});k.stack([{role:'info',text:k.info},{role:'cta',text:k.cta}],{x:M,y:820,w:W-2*M,h:220},{valign:'bottom',align:'right'});k.footer();}],
['Polaroid',k=>{const {th}=k;k.shape('rectangle',560,140,540,660,'#ffffff',{name:'Polaroid',rotation:5});k.photo('rectangle',595,175,470,470,{rotation:5});k.text('script',k.kicker,600,690,460,'center',{color:'#2b2b2b',o:{size:52,lines:1,font:'Caveat'},extra:{rotation:5,name:'Caption'}});k.shape('rectangle',760,110,150,48,k.mix(th.accent,'#ffffff',.45),{name:'Tape',rotation:-6,opacity:.9});k.stack([{role:'title',text:k.title,size:90,o:{lines:4}},{role:'sub',text:k.sub},{role:'cta',text:k.cta}],{x:M,y:150,w:440,h:880},{valign:'center'});k.footer({line:false});}],
['Minimal centre',k=>{const {th}=k;k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:124,w:900,o:{lines:3}},{role:'rule',w:60,gap:34},{role:'sub',text:k.sub,w:700,o:{lines:3}}],{x:M,y:200,w:W-2*M,h:720},{align:'center',valign:'center'});k.text('info',k.info,M,960,W-2*M,'center',{color:th.muted,o:{size:24}});k.footer({line:false});}],
['Badge seal',k=>{const {th}=k;k.shape('circle',300,120,600,600,th.accent,{name:'Badge'});k.shape('ring',320,140,560,560,th.onAccent,{name:'Badge ring',opacity:.35});k.stack([{role:'kicker',text:k.kicker,color:th.onAccent,w:380},{role:'number',text:k.num[0],size:170,color:th.onAccent,w:420},{role:'label',text:k.num[1],color:th.onAccent,w:360,o:{lines:2}}],{x:390,y:230,w:420,h:380},{align:'center',valign:'center'});k.stack([{role:'title',text:k.title,size:70,o:{lines:2}},{role:'sub',text:k.sub,w:840,o:{lines:2}}],{x:M,y:770,w:W-2*M,h:270},{align:'center',valign:'center'});k.deco(0,140,200,110,110,th.accent);k.deco(1,950,560,110,110,th.accent);k.footer();}],
['Magazine cover',k=>{const {th}=k;k.photo('rectangle',0,0,1200,1200,{quiet:true,color:th.soft});k.photo('arch',400,330,540,760,{});k.text('title',k.sec.label,M,60,W-2*M,'center',{o:{size:150,lines:1},color:th.ink,extra:{name:'Masthead'}});k.stack([{role:'title',text:k.title,size:60,o:{lines:5}},{role:'rule',w:70}],{x:M,y:330,w:290,h:580},{valign:'top'});k.text('info',k.info,M,950,290,'left',{o:{lines:4,size:24}});k.pill(k.cta,W-M,1060,{align:'right',size:24});}],
['Steps',k=>{const {th}=k;k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:76,o:{lines:2}}],{x:M,y:110,w:W-2*M,h:330});const items=k.items.slice(0,3),cw=(W-2*M-60)/3;items.forEach((it,i)=>{const x=M+i*(cw+30);k.shape('rounded',x,500,cw,420,i===1?th.accent:th.soft,{name:'Step card',radius:28});const on=i===1?th.onAccent:th.ink;k.text('number',String(i+1).padStart(2,'0'),x+30,530,cw-60,'left',{color:on,o:{size:96,lines:1}});k.text('item',it,x+30,720,cw-60,'left',{color:on,o:{size:34,lines:3}});});k.text('info',k.info,M,960,W-2*M);k.footer();}],
['Wave footer',k=>{const {th}=k;k.shape('semicircle',-200,760,1600,900,th.accent,{name:'Hill'});k.shape('wave-line',M,690,W-2*M,60,th.accent,{name:'Wave'});k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:100,o:{lines:3}},{role:'sub',text:k.sub,w:860,o:{lines:2}}],{x:M,y:110,w:W-2*M,h:540});k.stack([{role:'info',text:k.info,color:th.onAccent},{role:'cta',text:k.cta,o:{color:th.onAccent,textColor:th.accent}}],{x:M,y:880,w:W-2*M,h:240},{align:'center',valign:'center'});}],
['Card stack',k=>{const {th}=k;k.shape('rounded',150,170,900,820,th.accent,{name:'Back card',radius:40,rotation:-6,opacity:.85});k.shape('rounded',150,170,900,820,th.soft,{name:'Middle card',radius:40,rotation:3});k.shape('rounded',150,170,900,820,mix(th.bg,'#ffffff',th.dark?.06:.55),{name:'Front card',radius:40});k.stack([{role:'kicker',text:k.kicker},{role:'title',text:k.title,size:84,o:{lines:3}},{role:'sub',text:k.sub,w:680,o:{lines:3}},{role:'cta',text:k.cta}],{x:230,y:240,w:740,h:680},{valign:'center'});k.footer({line:false,y:1110});}],
['Festive border',k=>{const {th,sec}=k;const hang=sec.deco.includes('mango-toran')?'mango-toran':null;const fest=sec.group==='Festivals & days';if(hang)k.shape(hang,0,0,W,200,th.accent,{name:'Toran'});else for(let i=0;i<7;i++)k.deco(fest?i:0,M+i*165+10,60,fest?80:60,fest?80:60,th.accent);k.stack([{role:'script',text:k.kicker},{role:'title',text:k.title,size:110,o:{lines:3}},{role:'sub',text:k.sub,w:820,o:{lines:3}},{role:'info',text:k.info}],{x:M,y:250,w:W-2*M,h:700},{align:'center',valign:'center'});if(sec.deco.includes('diya')){k.shape('diya',W/2-110,980,220,110,th.accent,{name:'Decoration'});k.deco(0,M,1000,90,90,th.accent);k.deco(0,W-M-90,1000,90,90,th.accent);}else k.shape('wave-line',W/2-220,1020,440,50,th.accent,{name:'Decoration'});}]
];

// ---------- Catalogue ----------
const items=[];
SECTIONS.forEach((sec,si)=>{LAYOUTS.forEach(([lname],li)=>{const th=sec.themes[(li+si)%sec.themes.length],copy=li%sec.copies.length;items.push({id:'lib-'+sec.slug+'-'+String(li+1).padStart(2,'0'),name:sec.label+' \u00b7 '+lname,category:sec.label,section:sec.label,group:sec.group,family:'lib-'+LAYOUTS[li][0].toLowerCase().replace(/[^a-z]+/g,'-'),familyLabel:lname,layout:li,themeKey:th,styleLabel:THEMES[th].label,copy,ribbons:false,description:sec.copies[copy][1].replace(/[\u201c\u201d]/g,'')+' \u2014 '+lname.toLowerCase()+' layout in '+THEMES[th].label.toLowerCase()+'.',tags:[sec.group,sec.label,lname,THEMES[th].label,'no ribbons',...sec.copies[copy][5]]});});});
const groups=[...new Set(SECTIONS.map(s=>s.group))];

function create(id,assets={},options={}){
 const m=items.find(t=>t.id===id);if(!m)throw Error('Unknown template.');
 const sec=SECTIONS.find(s=>s.label===m.section),th=THEMES[m.themeKey],s=C.blank();
 s.name=m.name;s.templateId=id;s.background={...s.background,color:th.bg,ribbon:th.accent,accent:th.soft,visible:false,count:0,mode:'solid',seed:options.fresh&&C.newSeed?C.newSeed():20000+items.indexOf(m)};
 const k=kit(sec,th,sec.copies[m.copy],assets,id);LAYOUTS[m.layout][1](k);
 s.layers=k.L;s.layers.forEach((t,i)=>{t.id=id+'-layer-'+i;});return s;
}
const api={items,create,sections:SECTIONS.map(({group,label,slug})=>({group,label,slug})),groups,themes:THEMES,layouts:LAYOUTS.map(l=>l[0])};
root.StudioTemplateLibrary=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
