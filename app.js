const menu = document.querySelector('.menu-button');
const nav = document.querySelector('#navigation');
if (location.hash === '#approach') {
  const approach = document.getElementById('approach');
  if (approach) approach.open = true;
}
menu?.addEventListener('click', () => {
  const open = menu.getAttribute('aria-expanded') !== 'true';
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('is-open', open);
});
// Replacing this handler avoids stale menu references in the standalone preview router.
document.onkeydown = (event) => {
  if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') {
    menu.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); menu.focus();
  }
};
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  document.querySelectorAll('[data-category]').forEach(card => {
    card.hidden = button.dataset.filter !== 'All' && card.dataset.category !== button.dataset.filter;
  });
}));
document.querySelectorAll('[data-state]').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('[data-state]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  document.querySelector('#state-name').textContent = button.textContent;
  document.querySelector('#state-description').textContent = button.dataset.description;
  document.querySelector('#state-count').textContent = `STATE ${String(Number(button.dataset.state) + 1).padStart(2, '0')} / 08`;
}));

// Initialise only when an SCES demonstration or media component is present.
globalThis.ScecsDemo?.mount();
