import './styles.css'
import './components/item-card'
import { ApiError, getItems } from './api/client'
import type { ItemWithRemaining } from './models/types'
import { find } from './ui/dom'
import { places } from './ui/walk-format'
import { setWalkPhoto } from './ui/walk-photos'

const grid = find('.catalog__grid')
const reload = find<HTMLButtonElement>('.catalog__refresh')
const status = find('.catalog__status')
const featured = find('.hero__location')
let entries: ReturnType<typeof createEntry>[] = []
const search = find<HTMLInputElement>('.search__input')
const filters = document.querySelectorAll<HTMLButtonElement>('[data-category]')
const details = find<HTMLDialogElement>('#details')
const form = find<HTMLFormElement>('.booking')

function fillDetails(walk: ItemWithRemaining): void {
  setWalkPhoto(find('.panel__photo'), walk.id)
  find('#walk-title').textContent = walk.title
  find('[data-testid="details-distance"]').textContent = walk.feature
  find('[data-testid="details-remaining"]').textContent = places(walk.remaining)
  find('.panel__description').textContent = walk.description
  find<HTMLInputElement>('[name="itemId"]', form).value = walk.id
}

function showWalk(id: string): void {
  const walk = entries.find(({ card }) => card.item?.id === id)?.card.item
  if (!walk) return
  fillDetails(walk)
  details.showModal()
  details.scrollTop = 0
}

function createEntry(walk: ItemWithRemaining) {
  const row = document.createElement('li')
  const card = document.createElement('item-card')
  card.dataset.testid = 'walk-card'
  card.item = walk
  row.append(card)
  return { row, card }
}

grid.addEventListener('walk-select', (event) => showWalk(event.detail.id))

function updateCatalog(category = find('[data-category][aria-pressed="true"]').dataset.category) {
  const query = search.value.trim().toLowerCase()
  let count = 0
  for (const button of filters) {
    button.setAttribute('aria-pressed', String(button.dataset.category === category))
  }
  for (const { row, card } of entries) {
    const walk = card.item
    if (!walk) continue
    const matches = category === 'all' || walk.category === category
    const visible = matches && walk.title.toLowerCase().includes(query)
    row.hidden = !visible
    if (visible) count++
  }
  find('.catalog__count').textContent = String(count)
  find('.empty').hidden = entries.length === 0 || count > 0
}

async function loadCatalog(): Promise<void> {
  if (reload.disabled) return
  reload.disabled = true
  grid.setAttribute('aria-busy', 'true')
  status.dataset.state = 'loading'
  status.textContent = entries.length ? 'Обновление маршрутов…' : 'Загрузка маршрутов…'
  try {
    const walks = await getItems()
    entries = walks.map(createEntry)
    grid.replaceChildren(...entries.map(({ row }) => row))
    featured.hidden = !walks.some((walk) => walk.id === 'item-e')
    if (details.open) {
      const id = find<HTMLInputElement>('[name="itemId"]', form).value
      const selected = walks.find((walk) => walk.id === id)
      if (selected) fillDetails(selected)
      else details.close()
    }
    updateCatalog()
    status.dataset.state = walks.length ? 'ready' : 'empty'
    status.textContent = walks.length ? '' : 'В каталоге пока нет маршрутов.'
    reload.textContent = 'Обновить'
  } catch (error) {
    const reason = error instanceof ApiError ? error.message : 'Не удалось загрузить маршруты.'
    const http = error instanceof ApiError && error.status ? `HTTP ${error.status}. ` : ''
    const warning = entries.length
      ? ' Показаны предыдущие данные. Число мест могло измениться.'
      : ''
    status.dataset.state = 'error'
    status.textContent = http + reason + warning
    reload.textContent = 'Повторить'
  } finally {
    grid.setAttribute('aria-busy', 'false')
    reload.disabled = false
  }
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
reload.addEventListener('click', () => void loadCatalog())
void loadCatalog()

featured.addEventListener('click', () => showWalk('item-e'))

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
