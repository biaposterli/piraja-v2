import asyncio, sys, re, json, os
PASTA = os.environ.get('CENARIOS', '/tmp/rotulos-cenarios')
from playwright.async_api import async_playwright
src = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'rotulos_mapa.py')).read()
CHECK = re.search(r"CHECK = r'''(.*?)'''", src, re.S).group(1)
CEN = [
  ('grande_sp', 'municipio', 'brasil', None, 'areas'), ('grande_sp', 'municipio', 'estado', 'SP', 'areas'),
  ('grande_sp', 'municipio', 'estado', 'SP', 'pontos'), ('grande_sp', 'municipio', 'regiao', 'Sudeste', 'areas'),
  ('nordeste_litoral', 'municipio', 'regiao', 'Nordeste', 'areas'), ('nordeste_litoral', 'municipio', 'estado', 'PE', 'areas'),
  ('nordeste_litoral', 'municipio', 'brasil', None, 'pontos'),
  ('brasil_120', 'municipio', 'brasil', None, 'areas'), ('brasil_120', 'municipio', 'brasil', None, 'pontos'),
  ('poucos_5', 'municipio', 'brasil', None, 'areas'),
  ('bairros_recife', 'bairro', 'municipio', 'Recife/PE', None), ('bairros_bh', 'bairro', 'municipio', 'Belo Horizonte/MG', None),
  ('bairros_rio', 'bairro', 'municipio', 'Rio de Janeiro/RJ', None),
]
MODOS = sys.argv[1].split(',') if len(sys.argv) > 1 else ['nome']
SO = sys.argv[2].split(',') if len(sys.argv) > 2 else None
total = 0
async def main():
    global total
    async with async_playwright() as p:
        b = await p.chromium.launch()
        atual = None
        ctx = pg = None
        for planilha, nivel, rec, valor, estilo in CEN:
            if SO and planilha not in SO: continue
            if planilha != atual:
                if ctx: await ctx.close()
                ctx = await b.new_context(accept_downloads=True, viewport={'width': 1440, 'height': 900})
                # o login (cadastro por e-mail) fica de fora dos testes: sessão de teste já aberta
                await ctx.add_init_script("localStorage.setItem('piraja.sessao', JSON.stringify({email:'teste@exemplo.org',token:'teste',perfil:{nome:'Teste Automático'}}))")
                async def injeta(route):
                    resp = await route.fetch(); body = await resp.text()
                    await route.fulfill(response=resp, body=body.replace('const svg = figuraEstatica(r.cena);', 'const svg = figuraEstatica(r.cena); window.__svgMapa = svg; window.__seq = (window.__seq||0)+1;'))
                await ctx.route('**/js/mapa-painel.js*', injeta)
                arq = open(os.path.join(PASTA, f'{planilha}.xlsx'), 'rb').read()
                def faz_troca(arq):
                    async def troca(route):
                        await route.fulfill(status=200, body=arq, headers={'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
                    return troca
                await ctx.route('**/exemplos/Planilha_Teste_Piraja.xlsx*', faz_troca(arq))
                pg = await ctx.new_page()
                await pg.goto('http://localhost:8765/entero.html'); await pg.wait_for_timeout(1500)
                await pg.get_by_role('button', name='Planilha', exact=True).click(); await pg.wait_for_timeout(800)
                await pg.locator('[data-acao="abrir-teste"]:visible').first.click(); await pg.wait_for_timeout(8000)
                await pg.get_by_role('button', name='Relatório', exact=True).click(); await pg.wait_for_timeout(2000)
                await pg.get_by_role('button', name='Território', exact=True).last.click(); await pg.wait_for_timeout(1500)
                await pg.locator('[data-acao="ir-mapa"]').first.click(); await pg.wait_for_timeout(2500)
                atual = planilha
            await pg.locator(f'input[name="nivel"][value="{nivel}"]').check(); await pg.wait_for_timeout(1200)
            await pg.locator(f'input[name="recorte"][value="{rec}"]').check(); await pg.wait_for_timeout(1200)
            if valor: await pg.locator('select[name="valor"]').select_option(valor); await pg.wait_for_timeout(1200)
            if estilo: await pg.locator(f'input[name="estilo"][value="{estilo}"]').check(); await pg.wait_for_timeout(1200)
            for modo in MODOS:
                seq0 = await pg.evaluate('window.__seq||0')
                await pg.locator('select[name="rotulos"]').select_option(modo)
                for _ in range(120):
                    await pg.wait_for_timeout(500)
                    if (await pg.evaluate('window.__seq||0')) > seq0: break
                await pg.wait_for_timeout(500)
                svg = await pg.evaluate('window.__svgMapa')
                r = await pg.evaluate(CHECK, svg)
                nome = f'{planilha}-{nivel}-{rec}-{valor or ""}-{estilo or ""}-{modo}'.replace('/', '_')
                n = len(r['problemas']); total += n
                print(f"{nome:70s} rótulos {r['rotulos']:3d} linhas {r['linhas']:3d} problemas {n}")
                for x in r['problemas'][:6]: print('     ', x)
                open(os.path.join(PASTA, f'{nome}.svg'), 'w').write(svg)
        await b.close()
asyncio.run(main())
print('TOTAL DE PROBLEMAS', total)
sys.exit(1 if total else 0)
