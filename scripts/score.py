"""Render three synchronized original 16-bar stems at 120 BPM."""
import numpy as np, subprocess
sr=44100
rng=np.random.default_rng(66)
def osc(note,t): return 2*np.pi*440*2**((note-69)/12)*t
def put(at,dur,sound):
 t=np.arange(round(sr*dur))/sr
 x=sound(t)*np.minimum(1,t*140)*np.minimum(1,(dur-t)*30)
 pos=int(at*sr);n=min(len(buf)-pos,len(t));buf[pos:pos+n]+=x[:n];buf[:len(t)-n]+=x[n:]
def render(name):
 x=np.tanh(buf*.78)
 stereo=np.stack((x+.22*np.roll(x,15400),x+.2*np.roll(x,18300)),axis=1)
 subprocess.run(['ffmpeg','-loglevel','error','-y','-f','f32le','-ar',str(sr),'-ac','2','-i','-','-b:a','128k','public/audio/'+name+'.mp3'],input=(stereo*.77).astype('float32').tobytes(),check=True)
roots=[38,34,29,36,38,34,31,33]*2
for layer in range(3):
 buf=np.zeros(sr*32)
 for i,n in enumerate(roots):
  chord=[0,3 if n in (38,31) else 4,7,14 if n!=33 else 12]
  if layer==0:
   for j in chord:
    put(i*2,2.55,lambda t:.085*(1-np.exp(-t*3))*np.minimum(1,(2.55-t)*1.7)*sum(np.sin(osc(n+j+12,t)*k*r+.13*np.sin(t*26))/k for k in range(1,7) for r in (1.002,.997,1.0)))
   for b in range(8):
    put(i*2+b*.25,.29,lambda t:.44*np.exp(-6*t)*(np.sin(osc(n,t))+.28*np.sin(osc(n+12,t))+.13*np.sin(osc(n+19,t))))
  if layer==1:
   for b in range(16):
    put(i*2+b*.125,.16,lambda t:np.sin(osc(n+24+chord[[0,2,1,3,2,1,2,3][b%8]],t))*np.exp(-26*t)*.19)
    put(i*2+b*.125,.08,lambda t:np.diff(rng.normal(size=len(t)+1))*np.exp(-69*t)*(.105 if b%4==2 else .046))
   for b in range(4):
    put(i*2+b*.5,.39,lambda t:.93*np.sin(2*np.pi*(44*t-2*np.exp(-33*t)))*np.exp(-10*t))
    if b%2:put(i*2+b*.5,.31,lambda t:(rng.normal(size=len(t))*.45+.27*np.sin(t*1170))*np.exp(-14*t))
  if layer==2:
   notes=[[69,74,77,76],[74,70,69,65],[69,72,77,81],[79,76,72,67],[69,74,77,81],[82,81,77,74],[79,77,74,70],[69,73,76,81]][i%8]
   for note,b,d in zip(notes,[0,.75,1,1.5],[.81,.28,.56,.56]):
    put(i*2+b,d,lambda t:sum(.18*np.sin(osc(note,t)*k*r+.066*np.sin(31*t))/k for r in (.998,1.002) for k in (1,2,3,4))*np.exp(-t*1.1))
 buf+=np.roll(buf,int(.375*sr))*.24+np.roll(buf,int(.75*sr))*.13
 render(['horizon','kinetic','vesper'][layer])
