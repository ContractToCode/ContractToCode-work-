/** The browser tab: page name, number of unread messages, and "Incoming call" while it rings. */
let page = '';
let unread = 0;
let alert: string | null = null;
let blink: number | undefined;
let showAlert = false;

function draw() {
  const count = unread ? `(${unread > 99 ? '99+' : unread}) ` : '';
  document.title = alert && showAlert ? alert : `${count}${page} · Team Hub`;
}

export function setPageName(name: string): void {
  page = name;
  draw();
}

export function setUnreadCount(n: number): void {
  if (n === unread) return;
  unread = n;
  document
    .querySelector<HTMLLinkElement>('link[rel="icon"]')
    ?.setAttribute('href', n ? '/favicon-unread.svg' : '/favicon.svg');
  draw();
}

/** Takes turns with the page name once a second, so it's noticed among other tabs. */
export function setTitleAlert(text: string | null): void {
  alert = text;
  showAlert = Boolean(text);
  window.clearInterval(blink);
  if (text) {
    blink = window.setInterval(() => {
      showAlert = !showAlert;
      draw();
    }, 1000);
  }
  if (page) draw();
}
