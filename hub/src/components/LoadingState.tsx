/* eslint-disable @next/next/no-img-element -- SVG animado estático de /public/brand em tamanho fixo */
import React from "react";

interface LoadingStateProps {
  label: string;
  surface?: "light" | "dark";
  fullscreen?: boolean;
}

export function LoadingState({
  label,
  surface = "light",
  fullscreen = false,
}: LoadingStateProps) {
  const isDark = surface === "dark";

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: "16px",
        padding: fullscreen ? "48px 24px" : "32px 16px",
        minHeight: fullscreen ? "60vh" : "180px",
        backgroundColor: isDark ? "#07191C" : "#FBF9F5",
        color: isDark ? "#FBF9F5" : "#141E22",
        borderRadius: fullscreen ? "0px" : "10px",
        border: fullscreen ? "none" : `2px solid ${isDark ? "#0B4F59" : "#141E22"}`,
      }}
    >
      <img
        src={isDark ? "/brand/loader-fervedouro-dark.svg" : "/brand/loader-fervedouro-light.svg"}
        alt=""
        width={72}
        height={72}
      />
      <div style={{ textAlign: "center" }}>
        <p style={{ margin: 0, fontWeight: 700, fontSize: "1rem", fontFamily: "var(--disp, 'Space Grotesk', sans-serif)" }}>
          {label}
        </p>
      </div>
    </div>
  );
}
