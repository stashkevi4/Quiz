// Coordinates are in source pixels so the same framing and covers work at every zoom level.
export type Rect = [x: number, y: number, width: number, height: number]
type Picture = { alt: string; view: Rect; width?: number; covers?: Rect[] }

export const holidayPictures: Record<string, Picture> = {
  '/pictures/cartoon-a.jpg': {
    alt: 'Прозорий черевичок на червоній подушці серед іскор.',
    view: [0, 0, 192, 209],
  },
  '/pictures/cartoon-b.jpg': {
    alt: 'Два пласкі хвости в клітинку й тонкі лапи на фіолетовому тлі.',
    view: [0, 0, 464, 224],
  },
  '/pictures/cartoon-c.jpg': {
    alt: 'Червоний дракон у світлому восьмикутнику з чорною рамкою.',
    view: [0, 0, 128, 130],
  },
  '/pictures/cartoon-d.jpg': {
    alt: 'Пончик із рожевою глазур’ю та кольоровою посипкою на тлі жовтих літер.',
    view: [0, 0, 360, 320],
  },
  '/pictures/cartoon-e.jpg': { alt: 'Довгий золотий дракон на червоному тлі.', view: [0, 0, 761, 159] },
  '/pictures/meme-a.jpg': {
    alt: 'Чоловік у кепці та шкіряній куртці дає інтерв’ю у дворі.',
    view: [5, 45, 470, 270],
    width: 480,
  },
  '/pictures/meme-b.jpg': {
    alt: 'Чоловік у білій сорочці за столом на блакитному тлі розводить руками.',
    view: [22, 1, 440, 358],
    width: 480,
  },
  '/pictures/meme-c.jpg': {
    alt: 'Хлопчик у темній шапці й синій куртці посеред городу.',
    view: [0, 0, 1024, 564],
  },
  '/pictures/meme-d.jpg': {
    alt: 'Дівчина в червоній куртці позує на вулиці, поклавши руку на плече.',
    view: [142, 27, 195, 208],
    width: 480,
  },
  '/pictures/meme-e.jpg': {
    alt: 'Футболіст у зеленій формі дає інтерв’ю після матчу.',
    view: [0, 0, 480, 360],
  },
  '/pictures/label-a.webp': {
    alt: 'На етикетці усміхнене яблуко катається на скейтборді.',
    view: [0, 44, 255, 520],
    covers: [[0, 57, 255, 147]],
  },
  '/pictures/label-b.webp': {
    alt: 'На чорній банці велике біле поле, зелена емблема та слово «квас».',
    view: [0, 72, 257, 435],
    covers: [
      [0, 102, 18, 159],
      [5, 316, 82, 84],
    ],
  },
  '/pictures/label-c.webp': {
    alt: 'На етикетці розрізані апельсини, срібляста смуга і слово Fruit.',
    view: [0, 251, 202, 352],
    covers: [[6, 295, 65, 49]],
  },
  '/pictures/label-d.webp': {
    alt: 'На жовтій етикетці лимони, зелене дерево й напис «Лимонад».',
    view: [0, 218, 188, 280],
    covers: [[45, 288, 100, 18]],
  },
  '/pictures/label-e.webp': {
    alt: 'Зелена пляшка із синьою етикеткою, гілочкою естрагону та словом «Тархун».',
    view: [178, 429, 278, 412],
    width: 640,
    covers: [[219, 497, 199, 96]],
  },
  '/pictures/region-a.jpg': {
    alt: 'Смугасті кавуни, один розрізаний на скибки.',
    view: [0, 0, 630, 360],
  },
  '/pictures/region-b.webp': { alt: 'Свіжий улов сріблястих оселедців.', view: [0, 0, 600, 355] },
  '/pictures/region-c.webp': {
    alt: 'Огірок на виделці, поруч миска й банка з огірками.',
    view: [0, 0, 540, 449],
  },
  '/pictures/region-d.jpg': { alt: 'Стиглі темно-червоні черешні на гілці.', view: [0, 0, 300, 225] },
  '/pictures/region-e.webp': {
    alt: 'Пляшка мінеральної води з написом «Трускавецька».',
    view: [199, 215, 202, 352],
    width: 600,
  },
}
