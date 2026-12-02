/** Scarica un file da un indirizzo del server (il programma per Windows e il telefono lo salvano come il browser). */
export function scarica(url: string): void {
  const a = Object.assign(document.createElement('a'), { href: url, download: '' });
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
}
