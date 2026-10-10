from pathlib import Path
import math, json, textwrap, zipfile, argparse
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
from PIL import Image, ImageOps, ImageDraw, ImageFont
import fitz

ROOT = Path(__file__).resolve().parent
if ROOT.name == 'tools': ROOT = ROOT.parent
parser = argparse.ArgumentParser(description='Render the Echoes of Unity gameplay system diagrams.')
parser.add_argument('--output', type=Path, default=ROOT/'docs'/'gameplay-systems')
OUT = parser.parse_args().output.resolve()
OUT.mkdir(parents=True, exist_ok=True)
W, H = 1600, 1120
FONTS = Path('/usr/share/fonts/truetype/dejavu')
pdfmetrics.registerFont(TTFont('Sans', str(FONTS/'DejaVuSans.ttf')))
pdfmetrics.registerFont(TTFont('Bold', str(FONTS/'DejaVuSans-Bold.ttf')))
pdfmetrics.registerFont(TTFont('Serif', str(FONTS/'DejaVuSerif.ttf')))
C = dict(bg='#F5F2E9', card='#FFFEFA', ink='#193E39', muted='#5D706A', line='#9AABA4',
         teal='#237B70', green='#50764E', blue='#3E729B', plum='#806590', gold='#A87325',
         amber='#A16B24', amberbg='#FFF6E7', violetbg='#F1EBF7', coral='#AC6350', rule='#D8DFD5')

def col(v): return HexColor(C.get(v,v))
def wrap(s,font,size,width):
    result=[]
    if not s: return result
    for para in s.split('\n'):
        if not para: result.append(''); continue
        line=''
        for word in para.split():
            test=(line+' '+word).strip()
            if pdfmetrics.stringWidth(test,font,size)>width and line:
                result.append(line); line=word
            else: line=test
        result.append(line)
    return result

class Sheet:
    def __init__(self,num,slug,title,subtitle):
        self.num,self.slug,self.title,self.subtitle=num,slug,title,subtitle
        self.nodes=[]; self.edges=[]; self.labels=[]; self.custom=[]
    def box(self,id,x,y,w,h,title,body='',color='teal',status='current',tag=None,fs=22,ts=25):
        d=dict(id=id,x=x,y=y,w=w,h=h,title=title,body=body,color=color,status=status,tag=tag,fs=fs,ts=ts)
        self.nodes.append(d); return d
    def get(self,id): return next(n for n in self.nodes if n['id']==id)
    def point(self,id,side):
        n=self.get(id); x,y,w,h=[n[k] for k in ('x','y','w','h')]
        return {'t':(x+w/2,y),'b':(x+w/2,y+h),'l':(x,y+h/2),'r':(x+w,y+h/2)}[side]
    def arrow(self,a,b,aside='r',bside='l',via=None,color='teal',dash=False):
        self.edges.append(dict(points=[self.point(a,aside)]+(via or [])+[self.point(b,bside)],color=color,dash=dash))
    def path(self,pts,color='teal',dash=False): self.edges.append(dict(points=pts,color=color,dash=dash))
    def label(self,x,y,text,size=20,color='muted',font='Sans',anchor='left'):
        self.labels.append((x,y,text,size,color,font,anchor))
    def render(self,c):
        c.setFillColor(col('bg')); c.rect(0,0,W,H,fill=1,stroke=0)
        c.setFillColor(col('ink')); c.rect(0,H-15,W,15,fill=1,stroke=0)
        self.txt(c,64,58,'ECHOES OF UNITY',19,'ink','Bold')
        self.txt(c,1536,58,f'GAMEPLAY SYSTEMS  /  {self.num:02d}',17,'muted','Bold','right')
        self.txt(c,64,121,self.title,42,'ink','Serif')
        self.txt(c,64,166,self.subtitle,21,'muted')
        c.setStrokeColor(col('rule')); c.setLineWidth(1.5); c.line(64,H-194,1536,H-194)
        # Connections sit under the cards so endpoint joins stay clean.
        for e in self.edges:
            pts=e['points']; c.setStrokeColor(col(e['color'])); c.setFillColor(col(e['color'])); c.setLineWidth(3)
            c.setDash(8,6) if e['dash'] else c.setDash()
            p=c.beginPath(); p.moveTo(pts[0][0],H-pts[0][1])
            for x,y in pts[1:]: p.lineTo(x,H-y)
            c.drawPath(p,stroke=1)
            c.setDash()
            x,y=pts[-1]; px,py=pts[-2]; angle=math.atan2(y-py,x-px)
            q=c.beginPath(); q.moveTo(x,H-y)
            for theta in (angle+2.65,angle-2.65): q.lineTo(x+13*math.cos(theta),H-(y+13*math.sin(theta)))
            q.close(); c.drawPath(q,fill=1,stroke=0)
        for n in self.nodes:
            x,y,w,h=[n[k] for k in ('x','y','w','h')]
            state=n['status']; accent=n['color'] if state=='current' else ('amber' if state=='open' else 'plum')
            fill='card' if state=='current' else ('amberbg' if state=='open' else 'violetbg')
            c.setFillColor(col(fill)); c.setStrokeColor(col(accent)); c.setLineWidth(1.4)
            if state!='current': c.setDash(8,5)
            c.roundRect(x,H-y-h,w,h,14,fill=1,stroke=1); c.setDash()
            c.setFillColor(col(accent)); c.roundRect(x+18,H-y-42,5,22,2,fill=1,stroke=0)
            titlelines=wrap(n['title'],'Bold',n['ts'],w-65)
            ty=y+(30 if h<120 else 36)
            for line in titlelines: self.txt(c,x+37,ty,line,n['ts'],'ink','Bold'); ty+=n['ts']*1.19
            by=ty+(5 if h<120 else 10)
            if n['tag']:
                self.txt(c,x+26,by,n['tag'].upper(),15,accent,'Bold'); by+=30
            fs=n['fs']
            while fs>16 and by+(len(wrap(n['body'],'Sans',fs,w-52))-1)*fs*1.38>y+h-17:
                fs-=0.5
            for line in wrap(n['body'],'Sans',fs,w-52):
                if by>y+h-17: raise ValueError(f'Overflow sheet {self.num}, node {n["id"]}: {line} at {by} > {y+h-17}')
                self.txt(c,x+26,by,line,fs,'muted'); by+=fs*1.38
        for args in self.labels: self.txt(c,*args)
        for fn in self.custom: fn(c)
        c.setStrokeColor(col('rule')); c.line(64,H-1037,1536,H-1037)
        legends=[(64,'teal','Current direction',False),(355,'amber','Rule to confirm',True),(660,'plum','Later plan',True)]
        for x,color,label,dash in legends:
            c.setStrokeColor(col(color)); c.setLineWidth(3); c.setDash(6,4) if dash else c.setDash()
            c.line(x,H-1070,x+38,H-1070); c.setDash(); self.txt(c,x+50,1076,label,16,'muted')
        self.txt(c,1536,1076,f'10 OCT 2026  |  REVIEW DRAFT  |  {self.num:02d}/{len(sheets):02d}',16,'muted','Sans','right')
        c.showPage()
    @staticmethod
    def txt(c,x,y,text,size=20,color='muted',font='Sans',anchor='left'):
        c.setFillColor(col(color)); c.setFont(font,size)
        fn={'left':c.drawString,'center':c.drawCentredString,'right':c.drawRightString}[anchor]
        fn(x,H-y,text)

sheets=[]
def sheet(*args):
    s=Sheet(*args); sheets.append(s); return s
X=[64,576,1088]; CW=448

s=sheet(1,'01-gameplay-overview','The connected gameplay loop','How the major systems support one another. Numbers refer to the detailed sheets in this pack.')
for id,x,y,title,body,color,tag in [
 ('explore',64,246,'Explore the world','Discover regions, settlements, quests and wild Kinari.','green','02 / 05 / 07'),
 ('bond',576,246,'Understand and bond','Scan needs, respond appropriately and earn a Kinari\'s trust.','teal','02'),
 ('partner',1088,246,'Choose your partner','One active companion; manage the battle roster and sanctuary Kinari.','blue','05 / 06'),
 ('grow',1088,564,'Develop your Kinari','XP builds Power. Bond opens talents. Essence supports evolution.','plum','03'),
 ('apply',576,564,'Put abilities to work','Fight, traverse terrain, complete jobs and help people.','coral','04 / 05 / 06'),
 ('restore',64,564,'Reconnect the regions','Complete regional work, connect sanctuaries and grow Crosshaven.','gold','07 / 08')]:
    s.box(id,x,y,CW,219,title,body,color,tag=tag)
s.arrow('explore','bond');s.arrow('bond','partner');s.arrow('partner','grow','b','t')
s.arrow('grow','apply','l','r');s.arrow('apply','restore','l','r');s.arrow('restore','explore','t','b')
s.label(1260,524,'Activities feed growth',19,anchor='right')
s.label(330,524,'New reasons to explore',19,anchor='left')
s.box('state',64,874,448,120,'Persistent progress','World, economy and saving.  [10 / 11 / 12]','teal',fs=20,ts=23)
s.box('ui',576,874,448,120,'Player tools','Map, journal, menus and Unity Band.  [12]','blue',fs=20,ts=23)
s.box('future',1088,874,448,120,'A wider world','Further continents, Alphas and app.  [09 / 12]','plum','later',fs=20,ts=23)

s=sheet(2,'02-encounters-and-unity-band','Encounters, bonding and the Unity Band','Befriending brings a Kinari into your care. Its individual Bond then develops through shared experience.')
s.box('encounter',64,230,900,116,'Encounter a wild Kinari','Homeland provides the first encounter; later travel reveals more species.','green')
s.box('scan',64,402,900,132,'Observe, scan and learn','Reveal behaviour and approach clues; scanning builds species knowledge in the Codex.','blue')
s.arrow('encounter','scan','b','t')
for id,x,title,body in [('care',64,'Care / food','Pet, play or offer suitable food.'),('food',376,'Challenge','Meet its battle challenge, then invite it.'),('challenge',688,'Help / habitat','Assist it or improve its environment.')]:
    s.box(id,x,604,276,142,title,body,'teal',fs=20,ts=23)
    s.arrow('scan',id,'b','t',via=[(514,569),(x+138,569)])
s.box('trust',64,850,900,130,'Invitation accepted: the Kinari joins you','Choose a companion, roster or sanctuary destination. Bond grows through the relationship.','plum')
for id in ('care','food','challenge'):
    px=s.point(id,'b')[0]; s.arrow(id,'trust','b','t',via=[(px,797),(514,797)])
s.label(80,555,'Choose the response revealed by the scan.',16)
s.box('band',1050,230,486,337,'Regional attunement','A regional essence crystal fits inside the band.\nThe matching one-eighth dial segment lights up.\nA connected region enables its sanctuary transport link.','gold',fs=23,tag='8 ENCLOSED SEGMENTS')
s.box('delivery',1050,626,486,192,'Sanctuary delivery','Send a Kinari to a chosen eligible sanctuary. The portal transports Kinari; humans travel through the world.','blue',fs=22)
s.arrow('band','delivery','b','t')
s.box('open',1050,863,486,117,'Still to define','Recall, swapping and unconnected-affinity handling.','amber','open',fs=19,ts=23)

s=sheet(3,'03-kinari-progression','Three forms of Kinari growth','The later working model gives each pillar a distinct job; exact thresholds remain balance decisions.')
for id,x,title,body,color in [
 ('xp',64,'Experience (XP)','Battles, exploration and training build capability.','blue'),
 ('bond',576,'Bond','Travel, care, battles, jobs and shared activities develop individual trust.','teal'),
 ('essence',1088,'Essence','Affinity-related work and restoration develop elemental potential.','plum')]:
    s.box(id,x,250,448,200,title,body,color,tag='INPUT')
s.box('power',64,545,448,222,'Power and attacks','XP raises combat strength and improves attacks.\nWild Kinari can vary in strength.','blue',tag='COMBAT CAPABILITY')
s.box('talents',576,545,448,222,'World talents','Trust opens useful abilities, advanced jobs and mounting when the species supports it.','teal',tag='RELATIONSHIP BENEFITS')
s.box('evolve',1088,545,448,222,'Eligible evolution','Essence supports evolution and an XP / Power benefit. Species conditions still apply.','plum',tag='SPECIES DEVELOPMENT')
for a,b in [('xp','power'),('bond','talents'),('essence','evolve')]:s.arrow(a,b,'b','t')
s.label(253,500,'GROW CAPABILITY',17,'blue','Bold','right')
s.label(765,500,'BUILD TRUST',17,'teal','Bold','right')
s.label(1277,500,'DEVELOP AFFINITY',17,'plum','Bold','right')
s.box('stats',64,855,448,140,'Balance still open','Stat ranges, Power display and XP curves.','amber','open',fs=21,ts=23)
s.box('gate',576,855,448,140,'Species rules still open','Talent thresholds and which species evolve into mounts.','amber','open',fs=21,ts=23)
s.box('shift',1088,855,448,140,'Resonance Shift','Earlier name for combined growth. Exact gates and Essence spending need confirmation.','amber','open',fs=19,ts=23)

s=sheet(4,'04-real-time-combat','Real-time combat and move cooldowns','Latest explicit battle decision: three battle moves, each with its own reuse timer.')
s.box('roster',64,236,448,160,'Battle roster','Earlier target: six slots. Final size, active combatants and swapping remain open.','blue','open',fs=21)
s.box('battle',576,236,448,160,'Real-time battle','Use available moves while the encounter continues.','coral',fs=22)
s.box('outcome',1088,236,448,160,'Battle outcome','Success feeds progression. Defeat links to recovery; exact costs remain open.','green',fs=21)
s.arrow('roster','battle',dash=True);s.arrow('battle','outcome')
for i,x in enumerate(X,1):
    s.box(f'm{i}',x,480,448,128,f'Move {i}','Independent reuse cooldown.','coral',fs=22)
    s.arrow('battle',f'm{i}','b','t',via=[(800,438),(x+224,438)])
s.label(64,682,'THE SAME STATE LOOP RUNS SEPARATELY FOR EACH MOVE',18,'muted','Bold')
states=[('ready',64,344,'Ready','Move is available.'),('use',440,344,'Use move','Apply its effect.'),('cool',816,344,'Cooldown','This move recharges.'),('again',1192,344,'Ready again','Reuse when timer ends.')]
for id,x,w,title,body in states:s.box(id,x,719,w,118,title,body,'teal',fs=20,ts=24)
s.arrow('ready','use');s.arrow('use','cool');s.arrow('cool','again')
s.path([(1364,837),(1364,870),(236,870),(236,837)],color='teal')
s.box('formula',64,914,700,90,'Damage and affinity','Formula, effectiveness values and cooldown durations: playtest.','amber','open',fs=18,ts=20)
s.box('control',836,914,700,90,'Control rules to confirm','Targeting, movement, switching and companion / roster overlap.','amber','open',fs=18,ts=20)

s=sheet(5,'05-companions-and-travel','Companions, world talents and travel','One active companion travels with the player. Riding uses that companion when it is eligible.')
s.box('walk',64,230,448,158,'On foot','Running is the default way to explore. Terrain gives companion abilities a purpose.','green',fs=21)
s.box('comp',576,230,448,158,'Active companion','Selected bonded Kinari; usefulness and travel mode depend on its species.','teal',fs=21)
s.box('flight',1088,230,448,158,'Flight path network','Earlier plan: connect Skyridge, discover route masters, then use faster travel.','blue',fs=20)
s.box('follow',64,470,448,165,'Follow / carry','Walk or crawl; suitable small Kinari can perch or ride in a backpack.','teal',fs=21)
s.box('utility',576,470,448,165,'World talent','Use abilities such as water jets, freezing and rock breaking to help or progress.','teal',fs=21)
s.box('mount',1088,470,448,165,'Ride companion','Requires a mount-capable species and sufficient bond.','teal',fs=21)
for id in ('follow','utility','mount'):s.arrow('comp',id,'b','t',via=[(800,430),(s.point(id,'t')[0],430)])
s.label(64,698,'REGIONAL MOUNT ABILITIES DISCUSSED',21,'ink','Bold')
s.label(1536,698,'Species eligibility still applies',19,'muted','Sans','right')
rows=[('Azure Reach / Tide','Water traversal','blue'),('Embercrag / Ember','Lava traversal','coral'),('Frostmere / Frost','Ice traversal','blue'),('Skyridge / Gale','Flight','teal'),('Greenhollow / Verdant','Gather berries while riding','green'),('Stonefall / Terra','Higher leap','gold'),('Stormvale / Storm','Glow for night visibility','plum'),('Duskmire / Umbral','Quest draft: Veilwalk','amber')]
for i,(region,ability,color) in enumerate(rows):
    x=64 if i<4 else 836; y=730+(i%4)*65
    s.box(f'region{i}',x,y,700,54,region,'',color,'open' if i==7 else 'current',ts=20)
    s.label(x+330,y+36,ability,18,'muted')
s.label(64,1010,'Sanctuary portals move Kinari. Player travel uses the world, companions and transport routes.',19)

s=sheet(6,'06-sanctuaries-jobs-and-care','Sanctuaries, jobs and ongoing care','Kinari have useful roles beyond combat. Talent and bond connect the job system to progression.')
s.box('home',64,230,700,167,'Connected sanctuary','A home for bonded Kinari, with care and regional work. Choose a destination through the Unity Band.','teal',fs=22)
s.box('quota',836,230,700,167,'Daily job limit','Three jobs per day was the accepted cap. Scope and the meaning of a day need confirmation.','amber','open',fs=22)
s.label(64,459,'JOB FLOW',19,'ink','Bold')
for id,x,title,body in [
 ('select',64,'Select Kinari','Choose an available non-rostered Kinari with suitable talents.'),
 ('assign',440,'Assign a job','Use an available sanctuary job lot.'),
 ('work',816,'Work over time','Kinari carries out the assigned role.'),
 ('benefit',1192,'Receive benefit','Job-specific XP / Bond, currency or materials.')]:
    s.box(id,x,493,344,185,title,body,'green',fs=21,ts=24)
s.arrow('select','assign');s.arrow('assign','work');s.arrow('work','benefit')
s.arrow('home','select','b','t',via=[(414,437),(236,437)])
s.arrow('quota','assign','b','t',via=[(1186,432),(612,432)],color='amber',dash=True)
s.label(64,752,'OTHER SANCTUARY ROLES',19,'ink','Bold')
s.box('care',64,794,448,201,'Care and companionship','Feeding and shared activities support the relationship. Not every Kinari must be battling.','teal',fs=22)
s.box('training',576,794,448,201,'Training centre','Earlier idea: leave a Kinari for timed improvements to attack, defence or health.','amber','open',fs=22,tag='SERVICE RULES NOT LOCKED')
s.box('adoption',1088,794,448,201,'Rescue / adoption','NPCs can adopt spare Kinari through a rescue area. Capacity and return rules remain open.','green',fs=22)

s=sheet(7,'07-regions-quests-and-honour','Regional reconnection and player progress','Exploration, story connections and regional reputation are related, but do not unlock in exactly the same way.')
s.box('start',64,232,448,153,'Your homeland','Opening quests teach scanning, bonding, first companion and core abilities.','green',fs=21)
s.box('hub',576,232,448,153,'Reach Crosshaven','The neutral hub becomes the centre of the wider adventure.','gold',fs=21)
s.box('openworld',1088,232,448,153,'Open regional travel','Explore other regions after Crosshaven; sanctuary connections may remain story-gated.','blue',fs=21)
s.arrow('start','hub');s.arrow('hub','openworld')
s.box('quests',64,494,448,220,'Regional quests and help','Meet local people, solve problems and use Kinari talents across regions.','green',fs=23,tag='LOCAL ACTIVITY')
s.box('link',576,494,448,220,'Connect a sanctuary','Advance its story, attune the Unity Band and enable the regional transport link.','gold',fs=23,tag='STORY CONNECTION')
s.box('honour',1088,494,448,503,'Regional Honour','Local reputation unlocks more side quests and rewards.\n\nEarlier structure: five ranks. Higher ranks were intended to require more effort.\n\nExact thresholds, rank 4 / 5 rewards and service unlocks remain to be defined.','teal',fs=23,tag='REPUTATION TRACK')
s.arrow('openworld','quests','b','t',via=[(1312,438),(288,438)])
s.arrow('quests','link');s.arrow('quests','honour','b','l',via=[(288,751),(1053,751),(1053,745.5)])
s.box('improve',64,807,448,190,'Settlement projects','Quests, resources, money and jobs enable authored upgrades: bridges, markets or facilities.','green',fs=22)
s.box('grow',576,807,448,190,'Crosshaven grows','New regional connections expand the hub and create new opportunities.','gold',fs=22)
s.arrow('link','grow','b','t');s.arrow('grow','improve','l','r')
s.label(64,1022,'Design principle: reconnect communities while preserving each region\'s identity.',19)

s=sheet(8,'08-trials-and-severance','Unity Trials, Severance and the first campaign','Read each column from top to bottom, then move right. This is the story sequence previously outlined.')
lane_labels=['01  LEARNING AND RECONNECTION','02  BETRAYAL AND THE SHOCKWAVE','03  RECOVERY AND DISCOVERY']
for x,t in zip(X,lane_labels):s.label(x,242,t,17,'ink','Bold')
entries=[
 ('a1',64,284,'1. Opening and test trial','Homeland opening leads to Crosshaven. The first trial is deliberately easy.','green'),
 ('a2',64,529,'2. Regional Unity Trials','Reconnect regions and complete trials. Severance leaders study the player\'s Kinari.','green'),
 ('a3',64,774,'3. Return to Crosshaven','Reach the final Crosshaven trial after progressing through the regions.','gold'),
 ('b1',576,284,'4. The chairman revealed','Crosshaven\'s Unity Trials chairman is secretly leading Severance.','coral'),
 ('b2',576,529,'5. Combined abomination','Severance deploys its combined man-made Kinari. Defeat triggers an essence explosion.','coral'),
 ('b3',576,774,'6. Eight regional threats','Shockwaves spread. Eight regional abominations appear at the trial centres.','coral'),
 ('c1',1088,284,'7. Restore stability','Defeat each regional abomination; recover essence drops for research.','blue'),
 ('c2',1088,529,'8. Scientists decode it','Deliver the drops to Crosshaven scientists, who identify the essence sources.','blue'),
 ('c3',1088,774,'9. Beacons and the port','Visit sources, activate essence beacons and open the route to Continent 2.','plum')]
for id,x,y,title,body,color in entries:s.box(id,x,y,448,208,title,body,color,fs=22,ts=24)
for lane in ['a','b','c']:
    s.arrow(lane+'1',lane+'2','b','t');s.arrow(lane+'2',lane+'3','b','t')
s.label(64,1018,'Main-story target previously discussed: about 12 hours, excluding side quests. Timing is not a content estimate.',18)

s=sheet(9,'09-later-worlds-and-kinari','Later worlds, mixed Kinari and the Alphas','These remain longer-term plans. Their precise release phases and unlock requirements are not locked.')
s.box('c1',64,250,448,213,'Continent 1','Eight regions around Crosshaven. Reconnection opens the wider world.','green',tag='CURRENT WORLD')
s.box('c2',576,250,448,213,'Continent 2','A more advanced civilisation with Light, Metal, Cosmic and Psychic affinities.','plum','later',tag='BEYOND THE FIRST CONTINENT')
s.box('c3',1088,250,448,213,'The Wild Lands','Continent 3: an unsegregated patchwork of twelve biomes, ancient ruins and a central beacon.','plum','later',tag='EXPLORATION PLAN')
s.arrow('c1','c2',color='plum',dash=True);s.arrow('c2','c3',color='plum',dash=True)
s.box('mixed',64,581,448,250,'Mixed-affinity Kinari','Earlier plan: dual-region Kinari in transition areas; rare mixed Kinari via Crosshaven research.\nTiming and current status need confirmation.','amber','open',fs=21)
s.box('reborn',576,581,448,250,'A world reconnected','Earlier endgame: ancient ruins and freed Alphas restore balance and reshape regional boundaries.\nPreserve regional identity.','plum','later',fs=21)
s.box('alphas',1088,581,448,250,'Beneath the world','Underworld encounters with the Alpha Kinari: eight original affinities plus four from Continent 2.\nDistinct from man-made abominations.','plum','later',fs=21)
s.arrow('c3','alphas','b','t',color='plum',dash=True);s.arrow('alphas','reborn','l','r',color='plum',dash=True)
s.box('aff1',64,910,1472,91,'Affinity roster','First eight: Ember, Tide, Verdant, Storm, Terra, Frost, Gale, Umbral.  Later four: Light, Metal, Cosmic, Psychic.','blue',fs=19,ts=21)

s=sheet(10,'10-ecology-mastery-and-world','Ecology, Regional Mastery and the living world','Earlier working specifications: visible restoration, readable environmental effects and growing player knowledge.')
s.box('need',64,237,448,168,'Local imbalance','Identify a damaged habitat or missing environmental role.','green',fs=23)
s.box('help',576,237,448,168,'Cross-affinity help','Bring appropriate Kinari skills, resources and regional cooperation.','teal',fs=23)
s.box('change',1088,237,448,168,'Restoration state','Visible changes to water, plants, paths, wildlife or settlement activity.','green',fs=23)
s.arrow('need','help');s.arrow('help','change')
s.box('mastery',64,532,448,239,'Regional Mastery','Player knowledge and traversal familiarity. Homeland gives an initial advantage.\nSeparate from regional Honour; exact progression remains open.','amber','open',fs=22)
s.box('cycle',576,532,448,239,'Weather and time','Dawn, day, dusk and night; regional weather conditions.\nSelected species and travel conditions can respond. Exact effects remain open.','amber','open',fs=22)
s.box('encounters',1088,532,448,239,'Changed opportunities','Restoration changes encounters and resources; routes reopen and migration becomes possible.','green',fs=23)
s.arrow('change','encounters','b','t');s.arrow('cycle','encounters',color='amber',dash=True)
s.box('knowledge',64,858,448,135,'Knowledge loop','Exploration and scanning add Codex discoveries and environmental understanding.','blue',fs=20,ts=23)
s.box('bounds',576,858,448,135,'Rules to define','Cycle lengths, severe weather, resting to advance time and Mastery rewards.','amber','open',fs=20,ts=23)
s.box('identity',1088,858,448,135,'Restoration principle','Meet local needs while preserving each region\'s distinct ecology and identity.','green',fs=20,ts=23)
s.arrow('mastery','knowledge','b','t',color='amber',dash=True);s.arrow('encounters','identity','b','t')

s=sheet(11,'11-inventory-crafting-and-economy','Inventory, crafting, trade and investment','The earlier economy specification makes people, work and trade the source of money; wild Kinari do not drop coins.')
s.box('gather',64,238,448,183,'Obtain resources','Gather, buy, complete quests or receive job rewards. Regions provide different materials.','green',fs=23)
s.box('inventory',576,238,448,183,'Inventory','Food, consumables, materials, tools, equipment and key items. Kinari live in sanctuary / companion systems.','blue',fs=22)
s.box('crafting',1088,238,448,183,'Craft useful items','Known recipe + materials + suitable station. Some recipes need multiple regions.','gold',fs=23)
s.arrow('gather','inventory');s.arrow('inventory','crafting')
s.box('earn',64,536,448,215,'Earn currency','Quests, jobs, contracts and selling surplus goods.\nKinari adoption remains separate from selling goods.','gold',fs=22)
s.box('spend',576,536,448,215,'Use or invest','Food, treatment, tools, equipment, services and settlement / sanctuary improvements.','gold',fs=23)
s.box('trade',1088,536,448,215,'Reconnection improves trade','Restored routes expand stock, resources and recipe access. World progress drives changes.','green',fs=22)
s.arrow('earn','spend');s.arrow('crafting','spend','b','t',via=[(1312,478),(800,478)])
s.arrow('spend','trade');s.path([(1536,643),(1568,643),(1568,217),(40,217),(40,329),(64,329)],color='green')
s.box('currency',64,853,448,147,'Currency to confirm','Gold / silver direction; Copper and denomination conversions remain undecided.','amber','open',fs=21,ts=23)
s.box('capacity',576,853,448,147,'Capacity to confirm','Stack sizes, equipment slots, bulk storage and inventory upgrades.','amber','open',fs=21,ts=23)
s.box('recipes',1088,853,448,147,'Crafting to confirm','Exact recipes, stations, remote access and Kinari assistance rules.','amber','open',fs=21,ts=23)

s=sheet(12,'12-saving-recovery-tools-and-mobile','Saving, recovery, player tools and the app','Earlier save and recovery directions protect progress. Platform sync and exact penalties remain design questions.')
s.box('inventory',64,230,448,201,'Progress to preserve','Player location, Kinari growth, companion, roster, items, quests, jobs and the state of the world.','blue',fs=22)
s.box('quest',576,230,448,201,'Quests and journal','Active vs tracked quests; visited vs undiscovered map areas. Honour unlocks further side quests.','green',fs=22)
s.box('world',1088,230,448,201,'Recoverable failure','Kinari do not permanently die. Normal quests can be restarted, including failed timed quests.','green',fs=22)
s.box('craft',64,514,448,180,'Event saves','After battles, quest milestones, rest, important discoveries and sanctuary / settlement changes.','blue',fs=21)
s.box('save',576,514,448,180,'Save and resume','Autosave protects progress. Manual-save restrictions, slot counts and job-clock handling remain open.','blue',fs=21)
s.box('recovery',1088,514,448,180,'Defeat and recovery','Earlier options: treatment, free natural recovery or a safe-point / last-save return. Exact costs remain open.','amber','open',fs=21)
s.arrow('inventory','craft','b','t',color='blue')
s.arrow('craft','save',color='blue')
s.arrow('world','recovery','b','t',color='green')
s.arrow('quest','save','b','t',color='blue')
s.arrow('recovery','save','l','r',color='blue',dash=True)
s.box('ui',64,804,700,204,'Player screens and tools','Map, Kinari, moves, bond, team, inventory, quests, journal and settings.\nPlayer page: appearance, companion, regional Honour and achievements.','teal',fs=22)
s.box('mobile',836,804,700,204,'Linked companion app','Same account as the PC / console game. Check sanctuary jobs, walk with your companion and feed it.\nSync, distance rewards and offline rules remain open.','plum','later',fs=22)
s.arrow('save','mobile','b','t',via=[(800,751),(1186,751)],color='plum',dash=True)
s.label(1212,751,'Shared progress: rules to define',16,'plum')

pdf=OUT/'Echoes_of_Unity_Gameplay_Systems.pdf'
c=canvas.Canvas(str(pdf),pagesize=(W,H),pageCompression=1)
c.setTitle('Echoes of Unity - Gameplay Systems')
c.setAuthor('Echoes of Unity - Phil Hendry')
c.setSubject('Review draft of gameplay systems, current decisions and unresolved rules; 10 October 2026')
for s in sheets:s.render(c)
c.save()
doc=fitz.open(pdf)
for s,p in zip(sheets,doc):
    p.get_pixmap(matrix=fitz.Matrix(1.5,1.5),alpha=False).save(OUT/(s.slug+'.png'))
    (OUT/(s.slug+'.svg')).write_text(p.get_svg_image(text_as_path=False),encoding='utf-8')

# Contact sheet used only for visual quality review.
thumbs=[]
for s in sheets:
    im=Image.open(OUT/(s.slug+'.png')).convert('RGB'); im.thumbnail((800,560)); thumbs.append(im)
contact=Image.new('RGB',(1600,560*math.ceil(len(thumbs)/2)),'#D8DFD5')
for i,im in enumerate(thumbs):contact.paste(im,((i%2)*800,(i//2)*560))
qa=ROOT/'output'/'qa'; qa.mkdir(parents=True,exist_ok=True)
contact.save(qa/'diagram-contact-sheet.jpg',quality=90)

notes='''# Echoes of Unity - Gameplay Systems\n\nReview draft: 10 October 2026. Twelve numbered diagram images, a vector PDF and SVG versions.\n\nThe diagrams consolidate available conversation decisions; they are not an assertion that every balance value or planned subsystem has been signed off. Solid cards show the working direction, amber dashed cards show unresolved rules, and violet dashed cards show later plans.\n\n## Important revisions applied\n\n- The explicit 24 September 2026 combat decision supersedes older turn-based summaries: real-time battles, three moves, independent reuse cooldowns.\n- XP builds Power and attacks; Bond unlocks world talents; Essence supports eligible evolution with a Power/XP benefit. Exact numerical curves and evolution spending were not established.\n- The 2 October companion decision makes riding a function of the active companion. Species eligibility and bond matter.\n- The later fantasy setting uses castles and taverns; the more advanced second continent remains a future direction.\n- Reconnecting regions preserves their cultural identities.\n\n## Index\n\n1. Gameplay overview\n2. Encounters and Unity Band\n3. Kinari progression\n4. Real-time combat\n5. Companions and travel\n6. Sanctuaries, jobs and care\n7. Regions, quests and Honour\n8. Trials and Severance\n9. Later worlds and Kinari\n10. Ecology, Regional Mastery and world simulation\n11. Inventory, crafting and economy\n12. Saving, recovery, tools and mobile\n\n## Decisions to confirm\n\n- Battle roster size (earlier working target: six), active combatants, companion/roster overlap and swapping rules.\n- Whether three daily sanctuary jobs means global or per sanctuary, and whether a day is real-world or in-game. Retrieved summaries conflict on scope.\n- Whether Essence is spent on evolution or is persistent growth; required Power/Bond gates; whether Resonance Shift remains the term.\n- Unity Band recall, roster swap and unconnected-affinity rules.\n- Confirm the older quest draft's Duskmire Veilwalk (Umbral barrier traversal); remaining species and talent eligibility.\n- Sanctuary capacity, job outputs, training service and adoption reversibility.\n- Regional Honour thresholds and exact higher-rank rewards.\n- Inventory/crafting/shop rules; event save triggers; defeat costs and respawn; weather/day-night effects.\n- Dual-region Kinari and laboratory mixed Kinari: whether they remain in scope and where they enter the story.\n- Companion app sync, offline handling and distance rewards.\n\n## Evidence and limitations\n\nBased on the available Echoes of Unity project history and retrieved discussions dated 14, 22, 24 September and 1-2 October 2026. The saved September system specifications and the 19 September Echoes_of_Unity_Quest_Design.md were also inspected. They supply the earlier roster, acquisition/Codex, sanctuary job reservation, inventory/crafting, ecology, Regional Mastery, save/recovery and economy directions. Later explicit conversation changes take precedence: do not reintroduce the older turn-based combat, device name or separate mount selection. The quest draft is an earlier narrative variant; the later Trials/Severance sequence is shown here.\n\nTwo existing concept assets were inspected: Echoes of Unity Affinity Guide.png (1 October 2026) and Echoes of Unity: A Living World.png (1 October 2026). Their decorative text is not treated as an authoritative rule change. In particular the latter still says turn-based, conflicting with the explicit real-time decision. The affinity guide proposes effectiveness and Alpha immunity rules; these have not been promoted to confirmed combat rules here. Exact affinity matchups, multipliers and Alpha mechanics remain to validate.\n\nThe flowchart arrangement is editorial. Arrows summarise an intended gameplay relationship; they do not imply a database design or a tested Unreal implementation. No new numerical balance rules have been invented.\n'''
(OUT/'README.md').write_text(notes,encoding='utf-8')
manifest={'title':'Echoes of Unity - Gameplay Systems','date':'2026-10-10','diagrams':[{'number':s.num,'title':s.title,'png':s.slug+'.png','svg':s.slug+'.svg'} for s in sheets]}
(OUT/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
with zipfile.ZipFile(OUT/'Echoes_of_Unity_Gameplay_Diagrams.zip','w',zipfile.ZIP_DEFLATED) as z:
    selected=[pdf,OUT/'README.md',OUT/'manifest.json']+[OUT/(s.slug+ext) for s in sheets for ext in ('.png','.svg')]
    for p in selected:z.write(p,p.name)
print(json.dumps({'pdf':str(pdf),'pages':len(doc),'png_count':len(sheets),'zip':str(OUT/'Echoes_of_Unity_Gameplay_Diagrams.zip'),'files':[{'name':p.name,'bytes':p.stat().st_size} for p in sorted(OUT.iterdir())]},indent=2))
