import { mountTheme } from './ui.js';

// Mantém os atalhos compartilhados quando o mapa de clima ainda era a página inicial.
const climateSections = ['painel', 'territorio', 'goias', 'series', 'recorrencia', 'planilha', 'metodo', 'timeline'];
if (climateSections.includes(location.hash.slice(1))) {
  location.replace(`clima.html${location.search}${location.hash}`);
} else {
  mountTheme();
}
