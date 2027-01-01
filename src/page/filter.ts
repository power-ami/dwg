/** The box above a layer table shows only the rows that hold its text. */
for (const area of document.querySelectorAll<HTMLElement>('[data-filter]')) {
  const input = area.querySelector('input')!;
  const rows = [...area.querySelectorAll<HTMLElement>('tbody tr')];
  const none = area.querySelector<HTMLElement>('[data-none]')!;
  input.addEventListener('input', () => {
    const text = input.value.trim().toLowerCase();
    for (const row of rows) row.hidden = !row.textContent.toLowerCase().includes(text);
    none.hidden = rows.some((row) => !row.hidden);
  });
}
