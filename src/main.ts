import './styles.css'
import './components/item-card'
import { ApiError, getItems } from './api/client'
import { categories } from './domain/catalog'
import type { ItemWithRemaining } from './models/types'
import { bindBookingForm } from './ui/booking-form'
import { CatalogController } from './ui/controller'
import { find } from './ui/dom'
import { categoryNames, places } from './ui/walk-format'
import { setWalkPhoto } from './ui/walk-photos'

const grid = find('.catalog__grid')
const reload = find<HTMLButtonElement>('.catalog__refresh')
const status = find('.catalog__status')
const featured = find('.hero__location')
const catalog = new CatalogController()
const selection = find<HTMLButtonElement>('.selection')
let entries: ReturnType<typeof createEntry>[] = []
const search = find<HTMLInputElement>('.search__input')
const filters = document.querySelectorAll<HTMLButtonElement>('[data-category]')
const details = find<HTMLDialogElement>('#details')
const form = find<HTMLFormElement>('.booking')
const booking = bindBookingForm(form, details, loadCatalog)
let catalogRequest = 0

function renderSelection(): void {
  const walk = catalog.selected
  for (const { card } of entries) {
    card.toggleAttribute('data-selected', Boolean(walk && card.item?.id === walk.id))
  }
  selection.hidden = !walk
  find('.selection__title').textContent = walk?.title ?? ''
  find('.booking__walk').textContent = walk?.title ?? ''
  booking.setWalk(walk?.id)
  if (!walk) {
    details.close()
    return
  }
  setWalkPhoto(find('.panel__photo'), walk.id)
  find('.panel__category').textContent = categoryNames[walk.category]
  find('#walk-title').textContent = walk.title
  find('[data-testid="details-distance"]').textContent = walk.feature
  find('[data-testid="details-remaining"]').textContent = places(walk.remaining)
  find('.panel__description').textContent = walk.description
}

function showWalk(id: string): void {
  if (!catalog.select(id)) return
  renderSelection()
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

function updateCatalog(): void {
  const visible = new Set(catalog.results.map((walk) => walk.id))
  for (const button of filters) {
    button.setAttribute('aria-pressed', String(button.dataset.category === catalog.category))
  }
  for (const { row, card } of entries) {
    row.hidden = !card.item || !visible.has(card.item.id)
  }
  find('.catalog__count').textContent = String(visible.size)
  find('.empty').hidden = entries.length === 0 || visible.size > 0
  find('.filters__reset').hidden =
    visible.size === 0 || (!catalog.query && catalog.category === 'all')
}

async function loadCatalog(): Promise<boolean> {
  const request = ++catalogRequest
  reload.disabled = true
  grid.setAttribute('aria-busy', 'true')
  status.dataset.state = 'loading'
  status.textContent = entries.length ? 'Обновление маршрутов…' : 'Загрузка маршрутов…'
  try {
    const walks = await getItems()
    if (request !== catalogRequest) return false
    const previous = catalog.selected
    catalog.replace(walks)
    entries = walks.map(createEntry)
    grid.replaceChildren(...entries.map(({ row }) => row))
    featured.hidden = !walks.some((walk) => walk.id === 'item-e')
    renderSelection()
    updateCatalog()
    status.dataset.state = walks.length ? 'ready' : 'empty'
    status.textContent = walks.length ? '' : 'В каталоге пока нет маршрутов.'
    if (previous && !catalog.selected) {
      status.textContent += ' Выбранная прогулка больше недоступна. Данные формы сохранены.'
    }
    reload.textContent = 'Обновить'
    return true
  } catch (error) {
    if (request !== catalogRequest) return false
    const reason = error instanceof ApiError ? error.message : 'Не удалось загрузить маршруты.'
    const http = error instanceof ApiError && error.status ? `HTTP ${error.status}. ` : ''
    const warning = entries.length
      ? ' Показаны предыдущие данные. Число мест могло измениться.'
      : ''
    status.dataset.state = 'error'
    status.textContent = http + reason + warning
    reload.textContent = 'Повторить'
    return false
  } finally {
    if (request === catalogRequest) {
      grid.setAttribute('aria-busy', 'false')
      reload.disabled = false
    }
  }
}

for (const button of filters) {
  button.addEventListener('click', () => {
    const key = button.dataset.category
    const category = key === 'all' ? key : categories.find((value) => value === key)
    if (!category) return
    catalog.category = category
    updateCatalog()
  })
}
search.addEventListener('input', () => {
  catalog.query = search.value
  updateCatalog()
})
function resetFilters(): void {
  catalog.resetFilters()
  search.value = catalog.query
  updateCatalog()
  search.focus()
}
find('.filters__reset').addEventListener('click', resetFilters)
find('[data-testid="reset-filters"]').addEventListener('click', resetFilters)
selection.addEventListener('click', () => {
  if (catalog.selected) showWalk(catalog.selected.id)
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
form.addEventListener('reset', () => {
  if (booking.busy) return
  catalog.clearSelection()
  renderSelection()
  search.focus()
})
