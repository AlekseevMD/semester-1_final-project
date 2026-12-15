import type { ItemWithRemaining } from '../models/types'
import { find } from '../ui/dom'
import { categoryNames, places } from '../ui/walk-format'
import { setWalkPhoto } from '../ui/walk-photos'
import markup from './item-card.html?raw'
import styles from './item-card.css?inline'

const template = document.createElement('template')
template.innerHTML = markup
const sheet = new CSSStyleSheet()
sheet.replaceSync(styles)

declare global {
  interface HTMLElementTagNameMap {
    'item-card': ItemCard
  }

  interface HTMLElementEventMap {
    'defense-select': CustomEvent<{ id: string }>
  }
}

/**
 * <item-card> принимает прогулку через свойство item до или после подключения к DOM.
 * При изменении остатка присвойте item обновлённый объект.
 * Выбор мышью или клавиатурой вызывает всплывающее событие defense-select с detail.id.
 */
export class ItemCard extends HTMLElement {
  private readonly root = this.attachShadow({ mode: 'open' })
  private readonly button: HTMLButtonElement
  private currentItem?: Readonly<ItemWithRemaining>

  constructor() {
    super()
    this.root.adoptedStyleSheets = [sheet]
    this.root.append(document.importNode(template.content, true))
    this.button = find('.walk__open', this.root)
  }

  get item(): Readonly<ItemWithRemaining> | undefined {
    return this.currentItem
  }

  set item(value: Readonly<ItemWithRemaining>) {
    this.currentItem = value
    this.dataset.itemId = value.id
    setWalkPhoto(find('.walk__photo', this.root), value.id)
    find('.walk__category', this.root).textContent = categoryNames[value.category]
    find('.walk__open span', this.root).textContent = value.title
    find('[data-testid="walk-distance"]', this.root).textContent = value.feature
    find('[data-testid="walk-remaining"]', this.root).textContent = places(value.remaining)

    const date = value.description.match(/^(\d+ \S+) \d{4} года в (\d{2}:\d{2})/)
    find('.walk__date', this.root).hidden = !date
    find('.walk__date span', this.root).textContent = date ? `${date[1]} · ${date[2]}` : ''
    find('.walk', this.root).hidden = false
  }

  connectedCallback(): void {
    this.button.addEventListener('click', this.selectWalk)
  }

  disconnectedCallback(): void {
    this.button.removeEventListener('click', this.selectWalk)
  }

  private readonly selectWalk = () => {
    if (!this.currentItem) return
    this.button.dispatchEvent(
      new CustomEvent('defense-select', {
        detail: { id: this.currentItem.id },
        bubbles: true,
        composed: true,
      }),
    )
  }
}

customElements.define('item-card', ItemCard)
