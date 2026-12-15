export function find<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  const element = root.querySelector<T>(selector)
  if (!element) throw new Error(`Не найден элемент ${selector}`)
  return element
}
