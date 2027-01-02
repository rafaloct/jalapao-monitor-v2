'use client';

import { useState } from 'react';
import { RefreshCw, Download, Menu, X } from 'lucide-react';

interface TopBarProps {
  onRefresh: () => void;
  onOpenBackup: () => void;
  refreshing?: boolean;
}

const NAV_ITEMS = [
  { href: '/painel#aba-cockpit', label: 'Cockpit' },
  { href: '/painel#aba-capacidade', label: 'Capacidade' },
  { href: '/painel#aba-fluxo', label: 'Fluxo & Heatmap' },
  { href: '/painel#aba-registros', label: 'Registros' },
  { href: '/painel#aba-governanca', label: 'Governança' },
  { href: '/painel/contribuicoes', label: 'Contribuições' },
  { href: '/painel/fontes', label: 'Fontes do mapa' },
];

async function signOut() {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
  window.location.href = '/';
}

export function TopBar({ onRefresh, onOpenBackup, refreshing = false }: TopBarProps) {
  // Abaixo de 1280 px (xl — inclui celular, tablet em retrato e tablet em
  // paisagem a 1024 px) a barra de 6 links colidiria com a marca: o botão
  // Menu abre a mesma lista. Nunca esconder um link sem alternativa
  // (docs/funcionalidades.json, hub.painel-menu).
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 bg-jalapao-surface border-b border-jalapao-border">
      <a href="#conteudo-principal" className="skip-link">
        Ir para o conteúdo principal
      </a>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <a
          href="#conteudo-principal"
          className="flex items-center gap-2.5 min-h-[44px] min-w-0 shrink-0 group"
        >
          <span
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-jalapao-primaryDeep text-white flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.75" />
              <circle cx="12" cy="12" r="4.5" stroke="#B2EBF2" strokeWidth="1.75" />
              <circle cx="12" cy="12" r="1.5" fill="#FBC02D" />
            </svg>
          </span>
          <div className="leading-tight min-w-0">
            <span className="block font-display font-bold text-sm sm:text-base tracking-tight text-jalapao-text whitespace-nowrap">
              Jalapão Monitor
            </span>
            <span className="hidden sm:block text-xs text-jalapao-textMuted whitespace-nowrap">
              Painel territorial · BRT
            </span>
          </div>
        </a>

        <nav aria-label="Seções do painel" className="hidden xl:flex items-center gap-1 min-w-0">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="px-1.5 min-h-[44px] inline-flex items-center whitespace-nowrap text-sm font-medium text-jalapao-textMuted hover:text-jalapao-text hover:bg-jalapao-terra/70 rounded-lg transition-colors"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="menu-painel"
            className="xl:hidden px-3 min-h-[44px] inline-flex items-center gap-1.5 text-sm font-semibold text-jalapao-primaryDeep rounded-lg hover:bg-jalapao-terra/70"
          >
            {menuOpen ? (
              <X className="hidden sm:block w-4 h-4" aria-hidden="true" />
            ) : (
              <Menu className="hidden sm:block w-4 h-4" aria-hidden="true" />
            )}
            Menu
          </button>
          <a
            href="/"
            className="hidden sm:inline-flex px-3 min-h-[44px] items-center text-sm font-medium text-jalapao-textMuted hover:text-jalapao-text rounded-lg"
          >
            Início
          </a>
          <button
            type="button"
            onClick={signOut}
            className="hidden sm:inline-flex px-3 min-h-[44px] items-center text-sm font-medium text-jalapao-textMuted hover:text-jalapao-text rounded-lg"
          >
            Sair
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="btn-secondary px-3"
            aria-label="Atualizar dados agora"
            title="Atualizar dados agora"
          >
            <RefreshCw
              className={`w-4 h-4 text-jalapao-primaryDeep ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span className="hidden sm:inline xl:hidden">Atualizar</span>
          </button>
          <button
            type="button"
            onClick={onOpenBackup}
            aria-label="Exportar CSV"
            title="Exportar CSV"
            className="btn-primary px-3 sm:px-3.5 text-xs sm:text-sm whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Exportar CSV</span>
          </button>
        </div>
      </div>
      {menuOpen && (
        <nav id="menu-painel" aria-label="Seções do painel (menu)" className="xl:hidden border-t border-jalapao-border bg-jalapao-surface">
          <ul className="max-w-7xl mx-auto px-4 sm:px-6 py-2 grid grid-cols-1 sm:grid-cols-2 gap-1">
            {[...NAV_ITEMS, { href: '/', label: 'Início' }].map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-jalapao-text hover:bg-jalapao-terra/70"
                >
                  {item.label}
                </a>
              </li>
            ))}
            <li className="sm:hidden">
              <button
                type="button"
                onClick={signOut}
                className="flex w-full min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-jalapao-text hover:bg-jalapao-terra/70"
              >
                Sair
              </button>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
