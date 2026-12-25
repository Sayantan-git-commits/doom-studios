const assert=require('node:assert/strict'),C=require('./core.js');
for(const mode of ['legacy','solid','linear','radial','transparent']){
 const s=C.blank();Object.assign(s.background,{mode,visible:true,count:3,flat:false});
 const visible=C.svg(s);assert(visible.includes('stroke="url(#blueRibbon)"'),mode+' must draw ribbons');
 s.background.visible=false;assert(!C.svg(s).includes('stroke="url(#blueRibbon)"'),mode+' must hide ribbons');
 s.background.visible=true;s.background.count=0;assert(!C.svg(s).includes('stroke="url(#blueRibbon)"'),mode+' count zero hides ribbons');
 C.validate(JSON.parse(JSON.stringify(s)));
}
console.log('PASS: ribbons render and hide correctly on all five surface modes, including zero count and saved round trips.');
