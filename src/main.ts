import './styles.css'
import './components/item-card'
import { ApiError, getItems } from './api/client'
import { categories } from './domain/catalog'
import type { ItemWithRemaining } from './models/types'
import { filterStorage } from './storage/filters'
import { bindBookingForm } from './ui/booking-form'
import { bindBookings } from './ui/bookings'
import { CatalogController } from './ui/controller'
import { find } from './ui/dom'
import { categoryNames, places } from './ui/walk-format'
import { setWalkPhoto } from './ui/walk-photos'

const grid = find('.catalog__grid')
const reload = find<HTMLButtonElement>('.catalog__refresh')
const status = find('[data-testid="catalog-status"]')
const featured = find('.hero__location')
const catalog = new CatalogController()
const selection = find<HTMLButtonElement>('.selection')
let entries: ReturnType<typeof createEntry>[] = []
const search = find<HTMLInputElement>('.search__input')
const filters = document.querySelectorAll<HTMLButtonElement>('[data-category]')
const filterStatus = find('[data-testid="filters-status"]')
const draftStatus = find('[data-testid="draft-status"]')
const details = find<HTMLDialogElement>('#details')
const form = find<HTMLFormElement>('.booking')
const refreshBookings = bindBookings(
  (id) => entries.find(({ card }) => card.item?.id === id)?.card.item?.title ?? `Прогулка ${id}`,
  loadCatalog,
)
const booking = bindBookingForm(form, details, loadCatalog, refreshBookings)
let pendingDraftId = booking.restoreDraft()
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
  draftStatus.textContent = ''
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

function updateCards(walks: ItemWithRemaining[]): void {
  // При изменении остатков диалог должен вернуть фокус на ту же кнопку.
  if (
    entries.length === walks.length &&
    entries.every(({ card }, i) => card.item?.id === walks[i].id)
  ) {
    entries.forEach(({ card }, i) => {
      card.item = walks[i]
    })
    return
  }
  entries = walks.map(createEntry)
  grid.replaceChildren(...entries.map(({ row }) => row))
}

grid.addEventListener('defense-select', (event) => showWalk(event.detail.id))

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
  reload.setAttribute('aria-disabled', 'true')
  grid.setAttribute('aria-busy', 'true')
  status.dataset.state = 'loading'
  status.textContent = entries.length ? 'Обновление маршрутов…' : 'Загрузка маршрутов…'
  try {
    const walks = await getItems()
    if (request !== catalogRequest) return false
    const previous = catalog.selected
    catalog.replace(walks)
    // Ошибка GET не должна отменять восстановление при следующей попытке.
    const draftId = pendingDraftId
    if (draftId) catalog.select(draftId)
    pendingDraftId = undefined
    updateCards(walks)
    featured.hidden = !walks.some((walk) => walk.id === 'item-e')
    renderSelection()
    updateCatalog()
    status.dataset.state = walks.length ? 'ready' : 'empty'
    status.textContent = walks.length ? '' : 'В каталоге пока нет маршрутов.'
    if (draftId) {
      draftStatus.dataset.state = catalog.selected ? 'ready' : 'error'
      draftStatus.textContent = catalog.selected
        ? 'Черновик восстановлен. Откройте форму, чтобы продолжить бронирование.'
        : 'Прогулка из черновика больше недоступна. Выберите другую. Остальные поля сохранены.'
    }
    if (previous && !catalog.selected) {
      draftStatus.textContent = ''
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
      reload.removeAttribute('aria-disabled')
    }
  }
}

function restoreFilters(): void {
  const result = filterStorage.read()
  if (!result.ok) {
    filterStatus.dataset.state = 'error'
    filterStatus.textContent =
      result.reason === 'invalid'
        ? 'Сохранённые фильтры повреждены. Поиск и категория сброшены.'
        : 'Фильтры вкладки недоступны. Поиск и выбор категории работают без сохранения.'
  } else if (result.value) {
    catalog.query = result.value.query
    catalog.category = result.value.category
  }
  search.value = catalog.query
  updateCatalog()
}

function applyFilters(): void {
  updateCatalog()
  const { query, category } = catalog
  const saved =
    !query && category === 'all' ? filterStorage.remove() : filterStorage.save({ query, category })
  filterStatus.dataset.state = saved ? 'ready' : 'error'
  filterStatus.textContent = saved
    ? ''
    : 'Не удалось сохранить фильтры вкладки. После перезагрузки они могут измениться.'
}

for (const button of filters) {
  button.addEventListener('click', () => {
    const key = button.dataset.category
    const category = key === 'all' ? key : categories.find((value) => value === key)
    if (!category) return
    catalog.category = category
    applyFilters()
  })
}
search.addEventListener('input', () => {
  catalog.query = search.value
  applyFilters()
})
function resetFilters(): void {
  catalog.resetFilters()
  search.value = catalog.query
  applyFilters()
  search.focus()
}
find('.filters__reset').addEventListener('click', resetFilters)
find('[data-testid="reset-filters"]').addEventListener('click', resetFilters)
selection.addEventListener('click', () => {
  if (catalog.selected) showWalk(catalog.selected.id)
})
reload.addEventListener('click', () => {
  if (!reload.hasAttribute('aria-disabled')) void loadCatalog()
})
restoreFilters()
void loadCatalog()

featured.addEventListener('click', () => showWalk('item-e'))

find('[data-open="about"]').addEventListener('click', () =>
  find<HTMLDialogElement>('#about').showModal(),
)
for (const dialog of document.querySelectorAll('dialog')) {
  find('.panel__close', dialog).addEventListener('click', () => dialog.close())
}
form.addEventListener('reset', () => {
  if (booking.busy) return
  catalog.clearSelection()
  renderSelection()
  search.focus()
})
