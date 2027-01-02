// Pré-carregado no `next start` do e2e (node --import): CPTEC, INMET e GitHub falsos,
// para o teste não depender da rede nem do tempo de verdade.
// E2E_AVISO=1 publica um aviso vigente do INMET; sem ela, nenhum aviso.
const real = globalThis.fetch;
const brt = (ms) => new Date(ms - 3 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');

const previsao = () => {
  const dia = (n) => brt(Date.now() + n * 86_400_000).slice(0, 10);
  const dias = [0, 1, 2, 3].map(
    (n) =>
      `<previsao><dia>${dia(n)}</dia><tempo>pn</tempo><maxima>34</maxima><minima>22</minima><iuv>0</iuv></previsao>`,
  );
  return `<cidade><atualizacao>${dia(0)}</atualizacao>${dias.join('')}</cidade>`;
};

const avisos = () => ({
  hoje:
    process.env.E2E_AVISO === '1'
      ? [
          {
            id_aviso: 1,
            descricao: 'Chuvas Intensas',
            severidade: 'Perigo Potencial',
            inicio: brt(Date.now() - 3600_000),
            fim: brt(Date.now() + 12 * 3600_000),
            geocodes: '1712702,1715101,1720150',
            riscos: ['Chuva entre 20 e 30 mm/h ou até 50 mm/dia, ventos intensos (40-60 km/h).'],
          },
        ]
      : [],
  futuro: [],
});

// GitHub Release do APK de /baixar: mesma forma da API, valores de teste.
const release = {
  tag_name: 'app-v9.8.7',
  html_url: 'https://github.com/rafaloct/jalapao-monitor-v2/releases/tag/app-v9.8.7',
  published_at: '2026-12-17T17:38:37Z',
  assets: [
    {
      name: 'jalapao-monitor.apk',
      size: 92604737,
      digest: `sha256:${'ab12'.repeat(16)}`,
      browser_download_url: 'https://github.com/rafaloct/jalapao-monitor-v2/releases/download/app-v9.8.7/jalapao-monitor.apk',
    },
  ],
};

globalThis.fetch = (input, init) => {
  const url = String(input?.url ?? input);
  if (url.startsWith('https://servicos.cptec.inpe.br/')) return Promise.resolve(new Response(previsao()));
  if (url.startsWith('https://apiprevmet3.inmet.gov.br/')) return Promise.resolve(Response.json(avisos()));
  if (url.startsWith('https://api.github.com/')) return Promise.resolve(Response.json(release));
  return real(input, init);
};
