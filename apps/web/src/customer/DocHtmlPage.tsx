/**
 * A document that is a web page, drawn as the page. It runs without the app's origin, so its
 * scripts reach neither the app nor the customer's session, and links it opens leave the frame.
 */
export function DocHtmlPage(props: { html: string; title: string }) {
  return (
    <iframe
      title={props.title}
      srcDoc={props.html}
      sandbox="allow-scripts allow-popups"
      referrerPolicy="no-referrer"
      className="min-h-0 w-full flex-1 border-0 bg-white"
    />
  );
}
