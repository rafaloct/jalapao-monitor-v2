"use client";

import { useAtrativosLang } from "@/components/atrativos/AtrativosLang";
import { BrandLogos } from "@/components/BrandLogos";
import { PROJECT_CREDIT } from "@/lib/brand";
import { PRIVACY_PATH, TERMS_PATH } from "@/lib/legal-identity";

/** Funções da equipe; o rótulo por idioma fica em `institutional.roles`. */
type TeamRole = "coordenador_geral" | "professor_pesquisador" | "professor_extensionista" | "discente";

export interface TeamMember {
  name: string;
  role: TeamRole;
  period: string;
}

export const RESEARCH_TEAM: TeamMember[] = [
  { name: "Cleiton Silva Ferreira Milagres", role: "coordenador_geral", period: "26/04/2025 – 01/03/2027" },
  { name: "Poliana Oliveira Cardoso", role: "professor_pesquisador", period: "26/04/2025 – 01/03/2027" },
  { name: "Rafael Luciano da Silva", role: "discente", period: "26/04/2025 – 01/03/2027" },
  { name: "Pedro Augusto Miranda Borges", role: "discente", period: "26/04/2025 – 01/03/2027" },
  { name: "Lynda Carvalho Lopes", role: "discente", period: "26/04/2025 – 01/03/2027" },
  { name: "Renata Rauta Petarly", role: "professor_extensionista", period: "26/04/2025 – 01/03/2027" },
];

export interface InstitutionalFooterProps {
  variant?: "full" | "compact";
  showTeam?: boolean;
}

export function InstitutionalFooter({
  variant = "full",
  showTeam = true,
}: InstitutionalFooterProps) {
  const { lang, t: dict } = useAtrativosLang();
  const t = dict.institutional;
  const supporters = `NERUDS/UFT · FAPT · SEPLAN · ${t.government} · TrioVia`;
  if (variant === "compact") {
    return (
      <footer
        aria-label={t.creditsLabel}
        style={{
          padding: "16px 20px",
          backgroundColor: "#141E22",
          color: "#FBF9F5",
          borderTop: "2px solid #0B4F59",
          fontFamily: "var(--body, 'Plus Jakarta Sans', sans-serif)",
          fontSize: "0.82rem",
        }}
      >
        <div style={{ maxWidth: "960px", margin: "0 auto", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <BrandLogos />
            <span>
              <strong>Jalapão Monitor</strong> · {supporters}
              <span style={{ display: "block", marginTop: "2px", fontSize: "0.75rem", color: "rgba(251, 249, 245, 0.72)" }}>
                {PROJECT_CREDIT[lang]}
              </span>
            </span>
          </div>
          {showTeam && (
            <details style={{ cursor: "pointer" }}>
              <summary style={{ color: "#D99B26", fontFamily: "var(--mono, 'JetBrains Mono', monospace)", fontSize: "0.75rem" }}>
                {t.teamSummary}
              </summary>
              <ul style={{ margin: "10px 0 0", paddingLeft: "18px", lineHeight: 1.6, color: "#E6E2D8" }}>
                {RESEARCH_TEAM.map((m) => (
                  <li key={m.name}>
                    <strong>{m.name}</strong> — {t.roles[m.role]}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </footer>
    );
  }

  // variant === "full": só em /atrativos, logo acima do rodapé do layout, que
  // já traz as logos e o crédito — aqui ficam só texto e equipe.
  return (
    <footer
      aria-label={t.fullLabel}
      style={{
        backgroundColor: "#141E22",
        color: "#FBF9F5",
        borderTop: "3px solid #0B4F59",
        padding: "36px 24px 28px",
        fontFamily: "var(--body, 'Plus Jakarta Sans', sans-serif)",
      }}
    >
      <div style={{ maxWidth: "1120px", margin: "0 auto", display: "flex", flexDirection: "column", gap: "28px" }}>
        {/* Faixa de apoio institucional */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "16px",
            paddingBottom: "20px",
            borderBottom: "1px solid rgba(251, 249, 245, 0.16)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
            <span
              style={{
                fontFamily: "var(--mono, 'JetBrains Mono', monospace)",
                fontSize: "0.72rem",
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "#D99B26",
                border: "1px solid #D99B26",
                padding: "4px 8px",
                borderRadius: "4px",
              }}
            >
              {t.support}
            </span>
            <span style={{ fontSize: "0.92rem", fontWeight: 600 }}>
              {supporters}
            </span>
          </div>
          {/* v1 TWA (#268): rodapé completo só aparece em /atrativos; manter
              apenas links dentro do escopo do app do turista. */}
          <nav aria-label={t.linksLabel} style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "0.85rem" }}>
            <a href="/atrativos" style={{ color: "#FBF9F5", textDecoration: "underline" }}>{t.attractionsNow}</a>
            <a href={PRIVACY_PATH} style={{ color: "#FBF9F5", textDecoration: "underline" }}>{t.privacy}</a>
            <a href={TERMS_PATH} style={{ color: "#D99B26", textDecoration: "underline" }}>{t.terms}</a>
          </nav>
        </div>

        {/* Equipe de pesquisa */}
        {showTeam && (
          <div>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: "8px", marginBottom: "14px" }}>
              <h2
                style={{
                  margin: 0,
                  fontSize: "0.82rem",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "#D99B26",
                  fontFamily: "var(--mono, 'JetBrains Mono', monospace)",
                }}
              >
                {t.teamTitle}
              </h2>
              <span style={{ fontSize: "0.78rem", opacity: 0.72 }}>
                {t.teamSupport}
              </span>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "12px",
              }}
            >
              {RESEARCH_TEAM.map((member) => (
                <div
                  key={member.name}
                  style={{
                    backgroundColor: "rgba(11, 79, 89, 0.28)",
                    border: "1px solid rgba(251, 249, 245, 0.16)",
                    borderRadius: "8px",
                    padding: "12px 14px",
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "#FBF9F5" }}>{member.name}</div>
                  <div
                    style={{
                      marginTop: "4px",
                      fontSize: "0.76rem",
                      color: "#D99B26",
                      fontFamily: "var(--mono, 'JetBrains Mono', monospace)",
                    }}
                  >
                    {t.roles[member.role]}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Privacidade & LGPD */}
        <p style={{ margin: 0, fontSize: "0.78rem", lineHeight: 1.55, color: "rgba(251, 249, 245, 0.72)" }}>
          {t.privacyNote}
        </p>
      </div>
    </footer>
  );
}
