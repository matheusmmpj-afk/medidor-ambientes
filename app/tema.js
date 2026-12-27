// Roda antes da primeira pintura para o tema escolhido não piscar.
try {
  const tema = localStorage.getItem('medidor-tema');
  if (tema === 'claro' || tema === 'escuro') document.documentElement.dataset.tema = tema;
} catch { /* sem armazenamento: segue o tema do sistema */ }
