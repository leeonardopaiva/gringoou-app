/**
 * Tradutores automáticos e extensões do navegador trocam textos da página por fora do React. Na atualização
 * seguinte, o React tenta remover ou inserir um nó que mudou de pai e a tela quebra ("NotFoundError: The object
 * can not be found here" no Safari). Nesses casos, e só neles, a operação é ignorada ou feita no fim da lista.
 */
export function installDomGuard() {
  if (typeof Node === 'undefined') return;
  const { removeChild, insertBefore } = Node.prototype;

  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) {
      console.warn('[dom-guard] nó movido fora do React; remoção ignorada');
      return child;
    }
    return removeChild.call(this, child) as T;
  };

  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, reference: Node | null): T {
    if (reference && reference.parentNode !== this) {
      console.warn('[dom-guard] referência movida fora do React; nó inserido no fim');
      return insertBefore.call(this, node, null) as T;
    }
    return insertBefore.call(this, node, reference) as T;
  };
}
