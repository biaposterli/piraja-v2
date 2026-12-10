"""Confere os rótulos dos mapas no navegador: nenhum rótulo sobre outro, nenhuma linha cruzando
outra e nenhuma linha sobre texto ou número. Uso (com o site servido em localhost:8765):
    python3 tests/rotulos_mapa.py <modo: nome|valor|numero> [areas] [pontos]
Grava as figuras em /tmp/rotulos-mapa e termina com erro se achar algum problema."""
import asyncio, sys, json
from playwright.async_api import async_playwright
SAIDA = '/tmp/rotulos-mapa'
import os; os.makedirs(SAIDA, exist_ok=True)
PROBLEMAS = []
MODO = sys.argv[1] if len(sys.argv) > 1 else 'nome'
CHECK = r'''(svgTxt) => {
  const d = document.createElement('div'); d.style.cssText='position:absolute;left:0;top:0'; d.innerHTML = svgTxt; document.body.appendChild(d);
  const svg = d.querySelector('svg');
  const boxes = [];
  for (const t of svg.querySelectorAll('text[stroke="#FFFFFF"]')) { const b=t.getBBox(); boxes.push({k:'txt:'+t.textContent, b:[b.x,b.y,b.x+b.width,b.y+b.height]}); }
  for (const c of svg.querySelectorAll('circle[fill="#FFFFFF"]')) { if (+c.getAttribute('stroke-width') > 1.2) continue; /* círculos da legenda */ const r=+c.getAttribute('r'), x=+c.getAttribute('cx'), y=+c.getAttribute('cy'); boxes.push({k:'num', b:[x-r,y-r,x+r,y+r]}); }
  for (const r of svg.querySelectorAll('rect[fill-opacity=".95"]')) { const x=+r.getAttribute('x'), y=+r.getAttribute('y'); boxes.push({k:'lista', b:[x,y,x+ +r.getAttribute('width'),y+ +r.getAttribute('height')]}); }
  const lines = [...svg.querySelectorAll('line[stroke-linecap="round"]')].map(l=>[[+l.getAttribute('x1'),+l.getAttribute('y1')],[+l.getAttribute('x2'),+l.getAttribute('y2')]]);
  const ov=(a,b,f=0)=>!(a[2]-f<=b[0]+f||b[2]-f<=a[0]+f||a[3]-f<=b[1]+f||b[3]-f<=a[1]+f);
  const o=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
  const dseg=(p,q,r)=>{const vx=r[0]-q[0],vy=r[1]-q[1],L2=vx*vx+vy*vy;const t=L2?Math.max(0,Math.min(1,((p[0]-q[0])*vx+(p[1]-q[1])*vy)/L2)):0;return Math.hypot(p[0]-q[0]-t*vx,p[1]-q[1]-t*vy);};
  const cruz=(a,b,c,e)=>(o(a,b,c)*o(a,b,e)<0&&o(c,e,a)*o(c,e,b)<0)||Math.min(dseg(a,c,e),dseg(b,c,e),dseg(c,a,b),dseg(e,a,b))<1.5;
  const dentro=(p,b)=>p[0]>b[0]&&p[0]<b[2]&&p[1]>b[1]&&p[1]<b[3];
  const prob=[];
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++) if(ov(boxes[i].b,boxes[j].b,0.5)) prob.push('sobrepoe '+boxes[i].k+' / '+boxes[j].k);
  for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++) if(cruz(...lines[i],...lines[j])) prob.push('linhas cruzam '+i+'/'+j);
  for(const [a,b] of lines){ const L=Math.hypot(b[0]-a[0],b[1]-a[1]); for(const bx of boxes){ let hit=false; for(let k=1;k<40;k++){ const t=k/40; if(t*L>L-3) break; const p=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]; if(dentro(p,bx.b)){hit=true;break;} } if(hit) prob.push('linha sobre '+bx.k+' em '+bx.b.map(v=>Math.round(v)).join(',')); } }
  // todo número do mapa está na lista e vice-versa; a lista não é cortada
  const centros = boxes.filter(b=>b.k==='num').map(b=>[(b.b[0]+b.b[2])/2,(b.b[1]+b.b[3])/2]);
  const noMapa = new Set([...svg.querySelectorAll('text[dominant-baseline="central"]')].filter(t=>!t.getAttribute('stroke') && /^\d+$/.test(t.textContent) &&
    centros.some(([x,y])=>Math.abs(x- +t.getAttribute('x'))<1 && Math.abs(y- +t.getAttribute('y'))<1)).map(t=>t.textContent));
  const naLista = new Set([...svg.querySelectorAll('text')].map(t=>t.textContent).filter(t=>/^\d+  \S/.test(t)).map(t=>t.split(' ')[0]));
  for (const n of noMapa) if (!naLista.has(n)) prob.push('número '+n+' fora da lista');
  for (const n of naLista) if (!noMapa.has(n)) prob.push('item '+n+' da lista sem número no mapa');
  if ([...svg.querySelectorAll('text')].some(t=>t.textContent.startsWith('… e mais'))) prob.push('lista cortada');
  d.remove();
  return {rotulos: boxes.length, linhas: lines.length, problemas: prob};
}'''
async def gerar(pg, nome):
    await pg.wait_for_timeout(5000)
    btn = pg.locator('[data-mapa="png"]').first
    for _ in range(60):
        if await btn.is_enabled(): break
        await pg.wait_for_timeout(500)
    svg = await pg.evaluate('window.__svgMapa')
    r = await pg.evaluate(CHECK, svg)
    print(nome, 'rótulos', r['rotulos'], 'linhas', r['linhas'], 'PROBLEMAS', len(r['problemas']))
    for p in r['problemas'][:20]: print('   ', p)
    PROBLEMAS.extend(r['problemas'])
    async with pg.expect_download(timeout=120000) as dl:
        await btn.click()
    d = await dl.value; await d.save_as(f'{SAIDA}/{nome}.png')
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); ctx = await b.new_context(accept_downloads=True, viewport={'width':1440,'height':900})
        # o login (cadastro por e-mail) fica de fora dos testes: sessão de teste já aberta
        await ctx.add_init_script("localStorage.setItem('piraja.sessao', JSON.stringify({email:'teste@exemplo.org',token:'teste',perfil:{nome:'Teste Automático'}}))")
        async def injeta(route):
            resp = await route.fetch(); body = await resp.text()
            body = body.replace('const svg = figuraEstatica(r.cena);', 'const svg = figuraEstatica(r.cena); window.__svgMapa = svg;')
            await route.fulfill(response=resp, body=body)
        await ctx.route('**/js/mapa-painel.js*', injeta)
        pg = await ctx.new_page()
        await pg.goto('http://localhost:8765/entero.html'); await pg.wait_for_timeout(1500)
        await pg.get_by_role('button', name='Planilha', exact=True).click(); await pg.wait_for_timeout(800)
        await pg.locator('[data-acao="abrir-teste"]:visible').first.click(); await pg.wait_for_timeout(8000)
        await pg.get_by_role('button', name='Relatório', exact=True).click(); await pg.wait_for_timeout(2000)
        await pg.get_by_role('button', name='Território', exact=True).last.click(); await pg.wait_for_timeout(1500)
        await pg.locator('[data-acao="ir-mapa"]').first.click(); await pg.wait_for_timeout(2000)
        for estilo in (sys.argv[2:] or ['areas']):
            await pg.locator('input[name="nivel"][value="municipio"]').check(); await pg.wait_for_timeout(1200)
            est = pg.locator(f'input[name="estilo"][value="{estilo}"]')
            if await est.count(): await est.check(); await pg.wait_for_timeout(1200)
            await pg.locator('select[name="rotulos"]').select_option(MODO); await pg.wait_for_timeout(800)
            await gerar(pg, f'mapa-brasil-{MODO}-{estilo}')
        await pg.locator('input[name="nivel"][value="bairro"]').check(); await pg.wait_for_timeout(1500)
        await pg.locator('input[name="recorte"][value="municipio"]').check(); await pg.wait_for_timeout(1000)
        opts = await pg.locator('select[name="valor"] option').all_inner_texts()
        nat = [o for o in opts if o.startswith('Natal')]
        if nat: await pg.locator('select[name="valor"]').select_option(label=nat[0]); await pg.wait_for_timeout(1500)
        await pg.locator('select[name="rotulos"]').select_option(MODO); await pg.wait_for_timeout(800)
        await gerar(pg, f'mapa-natal-{MODO}')
        await b.close()
asyncio.run(main())
sys.exit(1 if PROBLEMAS else 0)
