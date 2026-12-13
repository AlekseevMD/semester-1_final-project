import './styles.css'
import items from '../data/items.json'
import { setWalkPhoto } from './ui/walk-photos'

// Для предпросмотра вёрстки используется начальный каталог без заявок.
const walks = items.map((item) => ({ ...item, remaining: item.capacity }))
type Walk = (typeof walks)[number]

function find<T extends HTMLElement = HTMLElement>(
  selector: string,
  root: ParentNode = document,
): T {
  const element = root.querySelector<T>(selector)
  if (!element) throw new Error(`Не найден элемент ${selector}`)
  return element
}

const grid = find('.catalog__grid')
const template = find<HTMLTemplateElement>('#walk-template')
const search = find<HTMLInputElement>('.search__input')
const filters = document.querySelectorAll<HTMLButtonElement>('[data-category]')
const details = find<HTMLDialogElement>('#details')
const form = find<HTMLFormElement>('.booking')

function places(count: number): string {
  if (count === 1) return '1 место'
  if (count >= 2 && count <= 4) return `${count} места`
  return `${count} мест`
}

function showWalk(walk: Walk): void {
  setWalkPhoto(find('.panel__photo'), walk.id)
  find('#walk-title').textContent = walk.title
  find('[data-testid="details-distance"]').textContent = walk.feature
  find('[data-testid="details-remaining"]').textContent = places(walk.remaining)
  find('.panel__description').textContent = walk.description
  find<HTMLInputElement>('[name="itemId"]', form).value = walk.id
  details.showModal()
  details.scrollTop = 0
}

for (const walk of walks) {
  const fragment = document.importNode(template.content, true)
  const card = find('.walk', fragment)
  card.dataset.itemId = walk.id
  setWalkPhoto(find('.walk__photo', card), walk.id)
  const date = walk.description.match(/^(\d+ \S+) \d{4} года в (\d{2}:\d{2})/)
  if (date) find('.walk__date span', card).textContent = `${date[1]} · ${date[2]}`
  else find('.walk__date', card).hidden = true
  find('.walk__category', card).textContent = find(`[data-category="${walk.category}"]`).textContent
  find('.walk__open span', card).textContent = walk.title
  find('[data-testid="walk-distance"]', card).textContent = walk.feature
  find('[data-testid="walk-remaining"]', card).textContent = places(walk.remaining)
  find('.walk__open', card).addEventListener('click', () => showWalk(walk))
  grid.append(fragment)
}

function updateCatalog(category = find('[data-category][aria-pressed="true"]').dataset.category) {
  const query = search.value.trim().toLowerCase()
  let count = 0
  for (const button of filters) {
    button.setAttribute('aria-pressed', String(button.dataset.category === category))
  }
  for (const walk of walks) {
    const matches = category === 'all' || walk.category === category
    const visible = matches && walk.title.toLowerCase().includes(query)
    find(`[data-item-id="${walk.id}"]`, grid).hidden = !visible
    if (visible) count++
  }
  find('.catalog__count').textContent = String(count)
  find('.empty').hidden = count > 0
}

for (const button of filters) {
  button.addEventListener('click', () => updateCatalog(button.dataset.category))
}
search.addEventListener('input', () => updateCatalog())
find('[data-testid="reset-filters"]').addEventListener('click', () => {
  search.value = ''
  updateCatalog('all')
  search.focus()
})
updateCatalog()

find('.hero__location').addEventListener('click', () => {
  const featured = walks.find((walk) => walk.id === 'item-e')
  if (featured) showWalk(featured)
})

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-open]')) {
  button.addEventListener('click', () =>
    find<HTMLDialogElement>(`#${button.dataset.open}`).showModal(),
  )
}
for (const dialog of document.querySelectorAll('dialog')) {
  find('.panel__close', dialog).addEventListener('click', () => dialog.close())
}
find('#bookings a').addEventListener('click', () => find<HTMLDialogElement>('#bookings').close())
form.addEventListener('submit', (event) => event.preventDefault())
form.addEventListener('reset', () => {
  find<HTMLInputElement>('[name="itemId"]', form).value = ''
  details.close()
})
