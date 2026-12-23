#!/usr/bin/env python3
"""Minimal dependency-free stdio MCP bridge for the legacy ESP32 HUD injury API."""
import copy, datetime, hashlib, json, re, secrets, sys, time, urllib.request, urllib.error

BASE = 'http://healthhud.local'
MAX_DOCUMENT = 262144
MAX_RESPONSE = 2 * 1024 * 1024
PREVIEWS = {}
STATES = ('active', 'recovering', 'healed')
LAYERS = ('skin', 'muscle', 'bone')
TYPES = ('', 'Fracture', 'Sprain', 'Strain', 'Contusion', 'Laceration', 'Dislocation', 'Tendon injury', 'Nerve irritation', 'Overuse', 'Other')
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError('Redirect refused; this bridge only contacts the local HUD.')
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())

def canonical(x):
    return json.dumps(x, sort_keys=True, separators=(',', ':'), ensure_ascii=True, allow_nan=False)
def digest(x):
    return hashlib.sha256(canonical(x).encode()).hexdigest()
def now_ms():
    return int(time.time()*1000)
def request(path, body=None):
    if path not in ('/api/injuries','/assets/atlas.json','/api/status'):
        raise ValueError('Unsupported HUD endpoint.')
    raw = canonical(body).encode() if body is not None else None
    if raw is not None and (path != '/api/injuries' or len(raw)>MAX_DOCUMENT):
        raise ValueError('Invalid or oversized write.')
    req = urllib.request.Request(BASE+path, data=raw, headers={'Accept':'application/json', **({'Content-Type':'application/json'} if raw is not None else {})}, method='PUT' if raw is not None else 'GET')
    try:
        with OPENER.open(req, timeout=8) as resp:
            b=resp.read(MAX_RESPONSE+1)
        if len(b)>MAX_RESPONSE: raise ValueError('HUD response too large.')
        return json.loads(b)
    except (OSError, urllib.error.URLError) as e:
        raise ValueError('HUD request failed. Confirm trusted local Wi-Fi, ESP32 power and healthhud.local access. '+str(e)) from e

def document():
    d=request('/api/injuries')
    if not isinstance(d,dict) or d.get('ver',1)!=1 or not isinstance(d.get('items'),list):
        raise ValueError('Unsupported injury document; no write attempted.')
    ids=set()
    for x in d['items']:
        if not isinstance(x,dict) or not isinstance(x.get('id'),str) or not x['id'] or x['id'] in ids:
            raise ValueError('Malformed or duplicate injury ID; no write attempted.')
        ids.add(x['id'])
    return d

def atlas():
    a=request('/assets/atlas.json')
    if not isinstance(a,dict) or not isinstance(a.get('nodes'),dict) or not isinstance(a.get('s'),dict): raise ValueError('Invalid anatomy atlas.')
    return a

def anatomical(a,id):
    if id in a['s']:
        s=a['s'][id]
        return {'id':id,'name':s['n'],'kind':'structure','side':s.get('sd'),'layers':[s['k']], 'highlight_supported':bool(s.get('ov'))}
    if id in a['nodes']:
        s=a['nodes'][id]
        return {'id':id,'name':s['n'],'kind':'region','layers':s['l'], 'highlight_supported':bool(s.get('ov'))}
    raise ValueError('Unknown anatomical target. Search the atlas first.')

def search_anatomy(query,limit=15):
    if not isinstance(query,str) or not query.strip() or len(query)>200: raise ValueError('Enter a short anatomy search.')
    if type(limit) is not int or not 1<=limit<=30: raise ValueError('Limit must be 1–30.')
    a=atlas(); q=query.casefold().strip(); tokens=re.findall(r'[\w]+',q)
    hits=[]
    for id in [*a['nodes'],*a['s']]:
        x=anatomical(a,id); name=x['name'].casefold(); side={'L':'left','R':'right','M':'midline'}.get(x.get('side'),'')
        hay=f'{name} {id.casefold()} {side} {" ".join(x["layers"])}'
        if q==id.casefold(): score=1000
        elif q==name: score=900
        elif q in name: score=500
        elif tokens and all(t in hay for t in tokens): score=300
        else: continue
        if x['kind']=='region': score+=10
        hits.append((score,x))
    hits.sort(key=lambda h:(-h[0],h[1]['name'],h[1]['id']))
    return {'matches':[x for _,x in hits[:limit]],'total':len(hits)}

def get_injuries(status='all'):
    if status not in ('all','live',*STATES): raise ValueError('Invalid status filter.')
    d=document(); a=atlas(); items=[]
    for x in d['items']:
        if x.get('del'): continue
        if status!='all' and not (status=='live' and x.get('s')!='healed') and x.get('s')!=status: continue
        try: name=anatomical(a,x.get('t',''))['name']
        except ValueError: name='Unknown atlas target'
        items.append({'record':x,'anatomical_name':name})
    return {'revision':d.get('rev'),'items':items,'count':len(items)}

def valid_date(x):
    if not isinstance(x,str): raise ValueError('Date must be YYYY-MM-DD or empty.')
    if x:
        if not re.fullmatch(r'\d{4}-\d{2}-\d{2}',x): raise ValueError('Date must be YYYY-MM-DD.')
        datetime.date.fromisoformat(x)
    return x

def check_text(x,n):
    if not isinstance(x,str) or len(x)>n: raise ValueError('Invalid or excessively long text.')
    return x

def preview_injury_change(operation, changes, injury_id=None):
    if operation not in ('add','update','resolve'): raise ValueError('Unsupported operation.')
    if not isinstance(changes,dict) or set(changes)-{'target','layer','status','pain','type','onset_date','recovery_date','notes'}:
        raise ValueError('Unrecognized change fields.')
    if operation=='resolve' and changes.get('status','healed')!='healed': raise ValueError('Resolve means healed.')
    if operation=='add' and injury_id is not None: raise ValueError('Add must not specify injury ID.')
    d=document(); a=atlas(); proposed=copy.deepcopy(d); old=None
    t=now_ms()
    if operation=='add':
        if not {'target','layer'}<=changes.keys(): raise ValueError('New injury needs target and layer.')
        x={'id':'inj_'+secrets.token_hex(12),'t':'','ly':'','s':'active','ty':'','d':'','p':None,'n':'','rd':'','c':t,'u':t,'h':[]}
        proposed['items'].append(x)
    else:
        x=next((r for r in proposed['items'] if r['id']==injury_id and not r.get('del')),None)
        if x is None: raise ValueError('Existing injury not found.')
        old=copy.deepcopy(x)
        if type(x.get('u',0)) is int: t=max(t,x.get('u',0)+1)
    for k,v in changes.items():
        if k=='target': x['t']=check_text(v,128)
        elif k=='layer':
            if v not in LAYERS: raise ValueError('Invalid layer.')
            x['ly']=v
        elif k=='status':
            if v not in STATES: raise ValueError('Invalid status.')
            x['s']=v
        elif k=='pain':
            if v is not None and (type(v) is not int or not 0<=v<=10): raise ValueError('Pain must be an integer 0–10 or null.')
            x['p']=v
        elif k=='type':
            if v not in TYPES: raise ValueError('Unsupported injury type. Use Other or blank if uncertain.')
            x['ty']=v
        elif k=='notes': x['n']=check_text(v,4000)
        elif k=='onset_date': x['d']=valid_date(v)
        elif k=='recovery_date': x['rd']=valid_date(v)
    if operation=='resolve': x['s']='healed'
    target=anatomical(a,x.get('t',''))
    if x.get('ly') not in target['layers']: raise ValueError('Layer is not supported by that anatomical target.')
    if x.get('s') not in STATES: raise ValueError('Invalid record status.')
    if old is None or x['s']!=old.get('s'):
        if not isinstance(x.get('h',[]),list): raise ValueError('Invalid existing status history.')
        x.setdefault('h',[]).append({'t':t,'s':x['s']})
        if old and old.get('s')=='healed' and x['s']!='healed' and 'recovery_date' not in changes: x['rd']=''
    x['u']=t; proposed['ver']=1
    rev=d.get('rev',0); proposed['rev']=max(t,rev+1 if type(rev) is int else t)
    if len(canonical(proposed).encode())>MAX_DOCUMENT: raise ValueError('Document exceeds firmware limit.')
    expiry=time.monotonic()+900
    for k,p in list(PREVIEWS.items()):
        if p['expires']<time.monotonic(): PREVIEWS.pop(k,None)
    if len(PREVIEWS)>=30: PREVIEWS.pop(next(iter(PREVIEWS)))
    token=secrets.token_urlsafe(18)
    PREVIEWS[token]={'expires':expiry,'before':digest(d),'proposed':proposed,'record_id':x['id']}
    return {'preview_id':token,'expires_in_seconds':900,'operation':operation,'anatomy':target,'before':old,'after':x,'saved':False,'notice':'Review the exact change with the user. Before committing, finish and close other injury editing sessions. Legacy firmware replaces the whole document and has no atomic conflict protection.'}

def commit_injury_change(preview_id,confirmed):
    if confirmed is not True: raise ValueError('Explicit user confirmation required.')
    p=PREVIEWS.pop(preview_id,None)
    if not p or p['expires']<time.monotonic(): raise ValueError('Preview expired or unavailable. Generate and confirm a fresh preview.')
    if digest(document())!=p['before']: raise ValueError('Conflict: the HUD document changed. Nothing written; create a fresh preview.')
    try:
        result=request('/api/injuries',p['proposed'])
    except Exception as e:
        raise ValueError('Write outcome uncertain; read current records before doing anything else. Do not retry blindly. '+str(e)) from e
    try: actual=document()
    except Exception as e: raise ValueError('Write sent but verification failed. Read current records before retrying. '+str(e)) from e
    if not isinstance(result,dict) or result.get('ok') is not True or digest(actual)!=digest(p['proposed']):
        raise ValueError('Write not verified or conflicting change detected. Inspect current records; do not retry blindly.')
    return {'saved':True,'verified':True,'record_id':p['record_id'],'revision':actual['rev'],'display':'Reload the iPad HUD, open Injuries to pull the changes, then return to Overview. Mac v0.1.4 uses manual JSON import.'}

def check_connection():
    s=request('/api/status'); d=document(); a=atlas()
    return {'reachable':True,'endpoint':BASE,'injury_records':len(d['items']),'anatomy_regions':len(a['nodes']),'anatomy_structures':len(a['s']),'status_endpoint_responded':isinstance(s,dict),'legacy_api_warning':'Injury API is unauthenticated HTTP on v0.7.3. Trusted LAN only. No public exposure.'}

def obj(properties,required=()):
    return {'type':'object','properties':properties,'required':list(required),'additionalProperties':False}
S={'type':'string'}
CHANGE=obj({'target':S,'layer':{'type':'string','enum':list(LAYERS)},'status':{'type':'string','enum':list(STATES)},'pain':{'type':['integer','null'],'minimum':0,'maximum':10},'type':{'type':'string','enum':list(TYPES)},'onset_date':S,'recovery_date':S,'notes':S})
TOOLS=[
 ('check_connection','Check local ESP32 reachability and atlas compatibility without exposing physiological data.',obj({}),check_connection,True),
 ('search_anatomy','Search real anatomical atlas IDs, region names and supported display layers.',obj({'query':S,'limit':{'type':'integer','minimum':1,'maximum':30}},['query']),search_anatomy,True),
 ('get_injuries','Read nondeleted injury records and resolved history from the HUD.',obj({'status':{'type':'string','enum':['all','live',*STATES]}}),get_injuries,True),
 ('preview_injury_change','Prepare a temporary proposed add/update/resolve without writing. Show the exact preview and obtain explicit approval before committing.',obj({'operation':{'type':'string','enum':['add','update','resolve']},'changes':CHANGE,'injury_id':{'type':['string','null']}},['operation','changes']),preview_injury_change,True),
 ('commit_injury_change','Save only a user-reviewed preview after explicit confirmation and closing other injury editors. Checks for conflicts and verifies the saved document. Do not retry ambiguous outcomes.',obj({'preview_id':S,'confirmed':{'type':'boolean','const':True}},['preview_id','confirmed']),commit_injury_change,False)]
REG={t[0]:t for t in TOOLS}

def dispatch(method,params):
    if method=='initialize':
        requested=params.get('protocolVersion','2024-11-05')
        return {'protocolVersion':requested if requested in ('2024-11-05','2025-03-26','2025-06-18','2025-11-25') else '2024-11-05','capabilities':{'tools':{'listChanged':False}},'serverInfo':{'name':'health-hud-ai','version':'0.1.0'}}
    if method=='ping': return {}
    if method=='tools/list':
        return {'tools':[{'name':n,'description':desc,'inputSchema':schema,'annotations':{'readOnlyHint':ro,'destructiveHint':not ro,'idempotentHint':False,'openWorldHint':True}} for n,desc,schema,fn,ro in TOOLS]}
    if method=='tools/call':
        try:
            name=params['name']; args=params.get('arguments',{})
            if name not in REG: raise ValueError('Unknown tool.')
            if not isinstance(args,dict): raise ValueError('Invalid arguments.')
            result=REG[name][3](**args)
            return {'content':[{'type':'text','text':json.dumps(result,ensure_ascii=False,allow_nan=False)}]}
        except Exception as e:
            return {'isError':True,'content':[{'type':'text','text':str(e)}]}
    raise KeyError(method)

def main():
    for line in sys.stdin:
        try: msg=json.loads(line)
        except Exception:
            print(json.dumps({'jsonrpc':'2.0','id':None,'error':{'code':-32700,'message':'Parse error'}}),flush=True); continue
        if not isinstance(msg,dict): continue
        if 'id' not in msg: continue
        try:
            res=dispatch(msg['method'],msg.get('params') or {})
            out={'jsonrpc':'2.0','id':msg['id'],'result':res}
        except KeyError:
            out={'jsonrpc':'2.0','id':msg['id'],'error':{'code':-32601,'message':'Method not found'}}
        except Exception:
            out={'jsonrpc':'2.0','id':msg['id'],'error':{'code':-32603,'message':'Internal error'}}
        print(json.dumps(out,ensure_ascii=True),flush=True)
if __name__=='__main__': main()
