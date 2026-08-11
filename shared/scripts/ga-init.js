// Google Analytics（GA4）初始化：抽成外部檔案是因為 CSP 的 script-src 只放行檔案來源，
// 行內 <script> 沒有 'unsafe-inline' 或對應 hash 會被瀏覽器整段擋下、永遠送不出事件。
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-Y71BG05C9H');
