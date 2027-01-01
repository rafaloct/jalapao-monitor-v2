import type { AtrativosLang } from './atrativos-i18n';

export interface PesquisadorTrio {
  id: 'juliana' | 'rafael' | 'cleiton';
  nome: string;
  iniciais: string;
  lattesUrl: string;
  resumo: Record<AtrativosLang, string>;
}

/**
 * Dados estritamente verificados no Currículo Lattes oficial (2027-01-01)
 * conforme diretriz editorial do mantenedor — sem acrescentar instituições,
 * cargos ou títulos não listados.
 */
export const TRIO_PESQUISADORES: readonly PesquisadorTrio[] = [
  {
    id: 'juliana',
    nome: 'Juliana Aguiar de Melo',
    iniciais: 'JM',
    lattesUrl: 'https://lattes.cnpq.br/5805373467410920',
    resumo: {
      pt: 'Economista pela UFV; mestra pela UFT; doutora pelo IPPUR/UFRJ; professora adjunta; vice-coordenadora do NERUDS.',
      en: 'Economist (UFV); Master’s degree (UFT); PhD (IPPUR/UFRJ); Adjunct Professor; Vice-Coordinator of NERUDS.',
      es: 'Economista por la UFV; magíster por la UFT; doctora por el IPPUR/UFRJ; profesora adjunta; vicecoordinadora del NERUDS.',
    },
  },
  {
    id: 'rafael',
    nome: 'Rafael Luciano da Silva',
    iniciais: 'RS',
    lattesUrl: 'https://lattes.cnpq.br/8960803734824510',
    resumo: {
      pt: 'Graduando em Administração.',
      en: 'Undergraduate student in Business Administration.',
      es: 'Estudiante de grado en Administración.',
    },
  },
  {
    id: 'cleiton',
    nome: 'Cleiton Silva Ferreira Milagres',
    iniciais: 'CM',
    lattesUrl: 'https://lattes.cnpq.br/5595459844030311',
    resumo: {
      pt: 'Doutor em Desenvolvimento Regional.',
      en: 'PhD in Regional Development.',
      es: 'Doctor en Desarrollo Regional.',
    },
  },
];

export interface TrioSectionStrings {
  eyebrow: string;
  title: string;
  lead: string;
  lattesLabel: string;
  lattesAriaPrefix: string;
}

export const TRIO_SECTION_I18N: Record<AtrativosLang, TrioSectionStrings> = {
  pt: {
    eyebrow: 'Trio de pesquisadores',
    title: 'Quem idealiza, pesquisa e mantém o projeto',
    lead: 'Formação e vínculos conferidos no Currículo Lattes oficial.',
    lattesLabel: 'Currículo Lattes',
    lattesAriaPrefix: 'Abrir Currículo Lattes de',
  },
  en: {
    eyebrow: 'Research trio',
    title: 'Who conceived, researches and maintains the project',
    lead: 'Background and roles verified on the official Lattes CV platform.',
    lattesLabel: 'Lattes CV',
    lattesAriaPrefix: 'Open official Lattes CV of',
  },
  es: {
    eyebrow: 'Trío de investigadores',
    title: 'Quiénes idean, investigan y mantienen el proyecto',
    lead: 'Formación y vínculos verificados en el Currículum Lattes oficial.',
    lattesLabel: 'Currículum Lattes',
    lattesAriaPrefix: 'Abrir el Currículum Lattes de',
  },
};
