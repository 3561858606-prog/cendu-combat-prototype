// Distances are world pixels; durations and rates use simulation seconds.
export const heroBase = {hp:100,speed:116,sprint:1.72,power:0,radius:6};
export const rules = {step:1/60,hitTime:.16,deathTime:.75,bulletHeight:15,handReach:10};
export const slots = {weapon:'weapon',aux:'aux',mobility:'mobility',q:'active',e:'active',p1:'passive',p2:'passive',p3:'passive',optic:'optic'};
export const slotNames = {weapon:'主武器',aux:'副装备',mobility:'机动',q:'主动 Q',e:'主动 E',p1:'被动 I',p2:'被动 II',p3:'被动 III',optic:'全息眼镜'};
export const items = {
  reflector:{name:'折返 · 反射步枪',slot:'weapon',icon:0,wield:{row:0,image:'rifle',pivot:[6,9],muzzle:24},bindings:{primary:'ricochetBolt',special:'reload'},resources:{ammo:{max:6,start:6}}},
  penetrator:{name:'穿透弹匣',slot:'passive',trait:'pierce'},
  relayScope:{name:'接力瞄准镜',slot:'optic',trait:'interruptShot',commands:['mark','squad']},
  capacitor:{name:'防护电容',slot:'passive',trait:'shieldCounter'},
  coupler:{name:'机动耦合器',slot:'passive',trait:'dashShot'},
  aftershock:{name:'余波导体',slot:'passive',trait:'empEcho'},
  pistol:{name:'弧点 · 能量手枪',slot:'weapon',icon:0,wield:{row:0,pivot:[5,9],muzzle:18},bindings:{primary:'bolt',special:'reload'},resources:{ammo:{max:8,start:8}}},
  sword:{name:'折光 · 能量长剑',slot:'weapon',icon:1,wield:{row:1,pivot:[5,9],restAngle:-.48},bindings:{primary:'cleave',special:'thrust'}},
  emitter:{name:'量子护盾发生器',slot:'aux',icon:2,bindings:{aux:'guard'},resources:{energy:{max:80,start:80,regen:5}}},
  brace:{name:'稳压护甲',slot:'aux',stats:{hp:24}},
  runner:{name:'矢量靴',slot:'mobility',bindings:{dash:'step'},resources:{stamina:{max:90,start:90,regen:19}}},
  blink:{name:'掠影靴',slot:'mobility',bindings:{dash:'blink'},resources:{stamina:{max:70,start:70,regen:16}}},
  barrier:{name:'量子护盾',slot:'active',icon:2,skill:'guard',resources:{energy:{max:80,start:80,regen:5}}},
  emp:{name:'电磁脉冲',slot:'active',icon:3,skill:'emp',resources:{energy:{max:80,start:80,regen:5}}},
  field:{name:'热阱信标',slot:'active',skill:'field',resources:{mana:{max:60,start:60,regen:4}}},
  seeker:{name:'锁相放电',slot:'active',skill:'seeker',resources:{energy:{max:80,start:80,regen:5}}},
  mend:{name:'纳米修复',slot:'active',skill:'mend',resources:{mana:{max:60,start:60,regen:4}}},
  lining:{name:'轻量纤维 · 移速 +12',slot:'passive',stats:{speed:12}},
  feedback:{name:'回授线圈 · 命中充能',slot:'passive',onHit:{resource:'energy',gain:3,interval:.25}},
  charger:{name:'蓄流环 · 加快回能',slot:'passive',regen:{energy:4}},
  lens:{name:'右眼战术观察镜',slot:'optic',commands:['mark','squad']},
};
export const starter={weapon:'pistol',aux:'emitter',mobility:'runner',q:'barrier',e:'emp',p1:'lining',p2:'feedback',p3:'charger',optic:'lens'};
export const skills={
  ricochetBolt:{name:'折返弹',kind:'projectile',aim:'direction',damage:23,speed:380,range:350,radius:2,knock:2,bounces:1,cost:{ammo:1},cooldown:.40,windup:.07,recovery:.16,move:.72,fx:'shot'},
  bolt:{name:'脉冲弹',kind:'projectile',aim:'direction',damage:17,speed:420,range:270,radius:2,knock:3,cost:{ammo:1},cooldown:.23,windup:.035,recovery:.11,move:.85,fx:'shot'},
  reload:{name:'换弹',kind:'refill',resource:'ammo',aim:'self',windup:.86,recovery:.08,move:.65,fx:'reload'},
  cleave:{name:'弧斩',kind:'area',aim:'direction',shape:'sector',range:52,angle:1.95,damage:26,knock:12,cooldown:.42,windup:.11,recovery:.19,move:.45,fx:'slash'},
  thrust:{name:'贯流',kind:'area',aim:'direction',shape:'rect',range:86,width:24,damage:39,knock:18,breakPower:2,cooldown:2.2,windup:.23,recovery:.25,move:.12,armor:1,fx:'thrust'},
  guard:{name:'量子护盾',kind:'guard',aim:'self',absorb:42,duration:3,cost:{energy:20},cooldown:5.5,recovery:.09,fx:'guard'},
  emp:{name:'电磁脉冲',kind:'area',aim:'self',shape:'circle',range:91,damage:17,breakPower:1,status:{stun:.85,slow:2},cost:{energy:24},cooldown:3.8,windup:.19,recovery:.13,move:.7,fx:'emp'},
  field:{name:'热阱信标',kind:'zone',aim:'position',shape:'circle',range:48,castRange:200,duration:2.3,period:.48,damage:5,status:{burn:1.6,slow:1},cost:{mana:19},cooldown:4,windup:.2,fx:'field'},
  seeker:{name:'锁相放电',kind:'lock',aim:'lock',castRange:200,damage:24,ignoreDodge:true,cost:{energy:14},cooldown:1.7,windup:.16,fx:'lock'},
  mend:{name:'修复',kind:'heal',aim:'self',heal:25,cost:{mana:16},cooldown:4,windup:.36,fx:'heal'},
  step:{name:'滑步',kind:'dash',aim:'direction',speed:330,duration:.20,cost:{stamina:25},cooldown:.55,fx:'dash'},
  blink:{name:'相移',kind:'dash',aim:'direction',speed:410,duration:.16,invulnerable:true,cost:{stamina:34},cooldown:.85,fx:'dash'},
};
export const statuses={slow:{speed:.48},burn:{period:.6,damage:4},stun:{},airborne:{}};
