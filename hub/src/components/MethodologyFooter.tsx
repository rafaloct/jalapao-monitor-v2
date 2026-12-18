export function MethodologyFooter() {
  return (
    <footer
      id="metodologia"
      className="border-t border-jalapao-border bg-jalapao-surface mt-10 scroll-mt-20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-sm text-jalapao-text">
              Regras de capacidade e semáforo
            </h2>
            <p className="text-xs text-jalapao-textMuted leading-relaxed">
              Estados calculados por regra determinística sobre a tabela normativa/operacional unificada (limite simultâneo e cota diária sincronizados entre app e Hub, distintos de capacidade de suporte ambiental): fluxo livre (&lt;70%), atenção (70–99%) e limite atingido (≥100%). Em fervedouros, o ciclo de referência na água é de 20 min por grupo. Redirecionamentos obedecem à trava ecológica anti-concentração (Anexo XII): apenas atrativos com status active, cota diária ≤80%, aprovação comunitária (CLPI) válida e deslocamento viável em estrada 4x4 (≤35 km / 60 min).
            </p>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-sm text-jalapao-text">
              Indicadores de pressão diária
            </h2>
            <p className="text-xs text-jalapao-textMuted leading-relaxed">
              O indicador de visitas hoje ÷ capacidade divide o total de pessoas acumuladas no dia pela capacidade física instalada — 2,0x quer dizer que o local já recebeu 2 vezes a sua capacidade hoje —, apoiando a leitura de carga ambiental por atrativo além da contagem pontual.
            </p>
          </div>

          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-sm text-jalapao-text">
              Coleta offline e fuso horário
            </h2>
            <p className="text-xs text-jalapao-textMuted leading-relaxed">
              Dados chegam dos tablets de campo em sincronização a cada 30s (armazenamento UTC no PocketBase; exibição e exportação em America/Sao_Paulo, BRT). Grupos usam códigos efêmeros anônimos (G-###, LGPD art. 6º, III) e todo ajuste manual gera evento imutável com motivo obrigatório (Dec. 099/2026 art. 4º). A ativação de atrativos (pending → active) exige aprovação comunitária CLPI (ASCOFAGAITA/Povoado do Prata, com dispensa de CADASTUR pela IN SECTUR-TO 002/2022) e dados comunitários sensíveis (pontos_mapa_falado.geojson, áudios e TCLEs) são segregados em cofre WORM fora da camada pública.
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-jalapao-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-jalapao-textMuted">
          <span>Jalapão Monitor · Coordenação Territorial do Tocantins</span>
          <span>Referência horária: America/Sao_Paulo (UTC-3)</span>
        </div>
      </div>
    </footer>
  );
}
