"""Render the editable holy sword sound palette to small mono PCM files."""
import json, math, random, struct, wave
from pathlib import Path
root=Path(__file__).resolve().parents[2]/'art/squad/lia'
bank=json.loads((root/'source/sfx.json').read_text());rate=24000
music=root/'audio';music.mkdir(exist_ok=True)
for key,voices in bank.items():
    samples=[0.]*(int(max(delay+life for _,_,_,delay,life,_ in voices)*rate)+1)
    rng=random.Random(key)
    for kind,hz0,hz1,delay,life,gain in voices:
        phase=0.;noise=0.;start=round(delay*rate);length=int(life*rate)
        for i in range(length):
            t=i/rate;f=i/max(1,length-1);hz=hz0*(hz1/hz0)**f;phase+=2*math.pi*hz/rate
            if kind=='noise':
                smooth=min(.95,2*math.pi*hz/rate);noise+=smooth*(rng.uniform(-1,1)-noise);sample=noise
            elif kind=='bell':sample=math.sin(phase+1.4*(1-f)*math.sin(phase*2.03))
            else:sample=math.sin(phase)
            env=min(1,t/.007)*(1-f)**1.6
            if start+i<len(samples):samples[start+i]+=sample*gain*env
    with wave.open(str(music/(key+'.wav')),'wb') as output:
        output.setparams((1,2,rate,0,'NONE',''));output.writeframes(b''.join(struct.pack('<h',round(32767*max(-.88,min(.88,s)))) for s in samples))
