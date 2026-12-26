import numpy as np
from PIL import Image, ImageDraw, ImageFilter
im=np.asarray(Image.open('../../frontend/public/ventureprep-logo.png').convert('RGBA')).astype(float)
H,W=im.shape[:2];K=12
r,g,b,a=[im[...,i] for i in range(4)];a=a/255
X=np.arange(W)[None].repeat(H,0)
green=((g-b)>28)&(g>r)&(X<W*.25)
l=(r+g+b)/3
v=np.where(green,a,0)
dark=np.where(X>W*.7,np.clip((209-l)/175,0,1),np.clip((235-l)/201,0,1))
k=np.where(green,0,a*dark)
gr=np.where((X>W*.7)&(dark<.5)&(a>.02),a,0)
up=lambda m:np.asarray(Image.fromarray(m.astype('f4')).resize((W*K,H*K),Image.BICUBIC))
def blur(m,s):
    n=int(3*s);x=np.arange(-n,n+1);q=np.exp(-x*x/2/s/s);q/=q.sum()
    for ax in(0,1): m=np.apply_along_axis(lambda c:np.convolve(c,q,'same'),ax,m)
    return m
def coherent(m,L=30,it=2,s=11):
    m=blur(up(m),3.0)
    yy,xx=np.mgrid[0:H*K,0:W*K].astype('f4')
    for _ in range(it):
        gy,gx=np.gradient(m);A,B,C=blur(gx*gx,s),blur(gx*gy,s),blur(gy*gy,s)
        th=.5*np.arctan2(2*B,A-C)+np.pi/2; coh=np.sqrt((A-C)**2+4*B*B)/(A+C+1e-9)
        tx,ty=np.cos(th),np.sin(th);acc=m.copy();w=np.ones_like(m)
        for d in range(3,L+1,3):
            q=np.exp(-(d/L)**2*2)*coh**3
            for sg in(1,-1):
                xi=np.clip(xx+sg*d*tx,0,W*K-1).astype(int);yi=np.clip(yy+sg*d*ty,0,H*K-1).astype(int)
                acc+=q*m[yi,xi];w+=q
        m=acc/w
    return m
def thin(m,hi=.46,lo=.15,e=4):
    A=m>hi; B=Image.fromarray(((m>lo)*255).astype('u1')).filter(ImageFilter.MinFilter(2*e+1))
    return A|(np.asarray(B)>0)
P=1100/331
V=thin(coherent(v),lo=.13,e=3);Kk=thin(coherent(k))
# bodies hidden behind the letters, redrawn by hand (coordinates read off the logo)
pts=[(862,180),(890,190),(905,215),(913,226),(930,244),(943,264),(955,284),(972,300),(990,309),(1008,317),(1030,333),(1046,356),(1055,385),(1057,440),(1052,480),(1040,505),(1018,520),(1003,484),(992,460),(978,443),(960,431),(944,428),(943,470),(946,520),(945,548),(927,548),(924,510),(918,470),(911,446),(906,470),(899,505),(896,548),(883,548),(884,500),(880,455),(874,410),(867,350),(862,290)]
G=coherent(gr,L=18,it=1)>.5
Gi=Image.fromarray((G*255).astype('u1'));d=ImageDraw.Draw(Gi);d.polygon([(x/P*K,y/P*K) for x,y in pts],fill=255)
G=blur(np.asarray(Gi)/255.,9)>.5
for n,m in(('v',V),('k',Kk),('g',G)): Image.fromarray((255-m*255).astype('u1')).filter(ImageFilter.GaussianBlur(3)).save(f'm_{n}.png')
