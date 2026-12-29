// Zero innerHTML, zero inline handlers — pure DOM API rendering (strict CSP compatible)

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

// البوابة لا تفتح الخزنة، فلا تعرض أرقامًا.
const reconSection = document.getElementById('reconSection');
reconSection.appendChild(el('p', '', 'افتح محفظتي لعرض أرقامك من الخزنة المشفّرة.'));
