import arches from '../images/Arki.jpeg'
import gardens from '../images/Sadi.jpeg'
import courtyards from '../images/Dvori.jpeg'
import mosaic from '../images/Mozaiki.jpeg'
import bridge from '../images/TeatralMost.jpeg'
import backwater from '../images/Zavod.jpeg'
import embankment from '../images/Naberejnaya.jpeg'
import island from '../images/Ostrov.jpeg'
import factory from '../images/Fabrica.jpeg'
import railway from '../images/Uzkoleika.jpeg'
import towers from '../images/VodBashni.jpeg'
import cranes from '../images/Krani.jpeg'

const photos: Record<string, { src: string; alt: string }> = {
  'item-a': { src: arches, alt: 'Арка над дорожкой в сосновом парке' },
  'item-b': { src: gardens, alt: 'Скамья у цветущих клумб в саду' },
  'item-c': { src: courtyards, alt: 'Деревянные игровые домики в заснеженном дворе' },
  'item-d': { src: mosaic, alt: 'Мозаика под аркой на кирпичном фасаде' },
  'item-e': { src: bridge, alt: 'Пешеходный мост с ажурными перилами через канал' },
  'item-f': { src: backwater, alt: 'Деревянные строения и настил у заводи' },
  'item-g': { src: embankment, alt: 'Вечерние фонари вдоль набережной' },
  'item-h': { src: island, alt: 'Круглая башня и каменная крепостная стена' },
  'item-i': { src: factory, alt: 'Высокие окна фабрики из красного кирпича' },
  'item-j': { src: railway, alt: 'Красный локомотив на лесной узкоколейке' },
  'item-k': { src: towers, alt: 'Водонапорная башня среди деревьев' },
  'item-l': { src: cranes, alt: 'Грузовые краны у причала' },
}

export function setWalkPhoto(image: HTMLImageElement, id: string): void {
  const photo = photos[id]
  image.hidden = !photo
  if (photo) {
    image.src = photo.src
    image.alt = photo.alt
  }
}
