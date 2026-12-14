/* eslint-disable @next/next/no-img-element -- logo estática local (/brand/fapt.png) em tamanho fixo */
import React from "react";

export interface TeamMember {
  name: string;
  role: string;
  period: string;
}

export const RESEARCH_TEAM: TeamMember[] = [
  { name: "Cleiton Silva Ferreira Milagres", role: "Coordenador Geral", period: "26/04/2025 – 01/03/2027" },
  { name: "Poliana Oliveira Cardoso", role: "Professor Pesquisador", period: "26/04/2025 – 01/03/2027" },
  { name: "Rafael Luciano da Silva", role: "Discente", period: "26/04/2025 – 01/03/2027" },
  { name: "Pedro Augusto Miranda Borges", role: "Discente", period: "26/04/2025 – 01/03/2027" },
  { name: "Lynda Carvalho Lopes", role: "Discente", period: "26/04/2025 – 01/03/2027" },
  { name: "Renata Rauta Petarly", role: "Professor Extensionista", period: "26/04/2025 – 01/03/2027" },
];

export interface InstitutionalFooterProps {
  variant?: "full" | "compact" | "tv";
  showTeam?: boolean;
  faptLogoSrc?: string;
}

export function InstitutionalFooter({
  variant = "full",
  showTeam = true,
  faptLogoSrc = "/brand/fapt.png",
}: InstitutionalFooterProps) {
  if (variant === "tv") {
    return (
      <footer
        aria-label="Apoio institucional e equipe de pesquisa"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "24px",
          padding: "12px 28px",
          backgroundColor: "#07191C",
          color: "#FBF9F5",
          borderTop: "2px solid #0B4F59",
          fontFamily: "var(--mono, 'JetBrains Mono', monospace)",
          fontSize: "13px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <span style={{ color: "#D99B26", fontWeight: 700, textTransform: "uppercase" }}>Apoio</span>
          <img src={faptLogoSrc} alt="FAPT" style={{ height: "28px", width: "auto", objectFit: "contain" }} />
          <span>SEPLAN · Governo do Tocantins · NERUDS/UFT · TrioVia</span>
        </div>
        <div style={{ opacity: 0.82, whiteSpace: "nowrap" }}>
          Pesquisa aplicada UFT (2025–2027) · Coord. Cleiton S. F. Milagres &amp; equipe NERUDS
        </div>
      </footer>
    );
  }

  if (variant === "compact") {
    return (
      <footer
        aria-label="Créditos institucionais"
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
            <img src={faptLogoSrc} alt="FAPT" style={{ height: "24px", width: "auto", objectFit: "contain" }} />
            <span>
              <strong>Jalapão Monitor</strong> · NERUDS/UFT · FAPT · SEPLAN · Governo do Tocantins · TrioVia
            </span>
          </div>
          {showTeam && (
            <details style={{ cursor: "pointer" }}>
              <summary style={{ color: "#D99B26", fontFamily: "var(--mono, 'JetBrains Mono', monospace)", fontSize: "0.75rem" }}>
                Equipe de pesquisa (NERUDS/UFT)
              </summary>
              <ul style={{ margin: "10px 0 0", paddingLeft: "18px", lineHeight: 1.6, color: "#E6E2D8" }}>
                {RESEARCH_TEAM.map((m) => (
                  <li key={m.name}>
                    <strong>{m.name}</strong> — {m.role}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </footer>
    );
  }

  // variant === "full"
  return (
    <footer
      aria-label="Rodapé institucional e equipe de pesquisa"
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
              Apoio institucional
            </span>
            <img src={faptLogoSrc} alt="FAPT" style={{ height: "32px", width: "auto", objectFit: "contain" }} />
            <span style={{ fontSize: "0.92rem", fontWeight: 600 }}>
              NERUDS/UFT · FAPT · SEPLAN · Governo do Tocantins · TrioVia
            </span>
          </div>
          <nav aria-label="Links institucionais" style={{ display: "flex", gap: "16px", flexWrap: "wrap", fontSize: "0.85rem" }}>
            <a href="/atrativos" style={{ color: "#FBF9F5", textDecoration: "underline" }}>Atrativos agora</a>
            <a href="/fila" style={{ color: "#FBF9F5", textDecoration: "underline" }}>Minha fila</a>
            <a href="/tv" style={{ color: "#FBF9F5", textDecoration: "underline" }}>Telão</a>
            <a href="https://triovia.org/jalapao/status/" style={{ color: "#FBF9F5", textDecoration: "underline" }}>Status</a>
            <a href="https://neruds.org/boletins" style={{ color: "#D99B26", textDecoration: "underline" }}>Boletins NERUDS</a>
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
                Equipe de Pesquisa · Projeto de Extensão NERUDS/UFT (abr/2025 – mar/2027)
              </h2>
              <span style={{ fontSize: "0.78rem", opacity: 0.72 }}>
                Apoio FAPT e SEPLAN · Território do Jalapão, Tocantins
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
                    {member.role}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Privacidade & LGPD */}
        <p style={{ margin: 0, fontSize: "0.78rem", lineHeight: 1.55, color: "rgba(251, 249, 245, 0.72)" }}>
          Privacidade: nos atrativos registramos fluxo (quantidades, horários, origem municipal declarada), sem nome, documento ou contato do turista; em pousadas e restaurantes, a reserva pode incluir nome do responsável e telefone opcional (LGPD). As sugestões de destino não substituem a orientação do condutor nem as regras do Naturatins e da prefeitura. © 2026 Jalapão Monitor · uma prova técnica TrioVia.
        </p>
      </div>
    </footer>
  );
}
