import { ArrowUpRight } from "lucide-react";

type Link = [title:string, note:string, url:string];
const basics: Link = ["Приготовление эспрессо", "Tasty Coffee · статья", "https://shop.tastycoffee.ru/blog/guide-espresso"];
const dial: Link = ["Настройка эспрессо по вкусу", "Tasty Coffee · статья", "https://shop.tastycoffee.ru/blog/kak-nastroit-espresso"];
const recipe: Link = ["Доза, выход и время", "Barista Hustle · видео на английском", "https://www.baristahustle.com/espresso-recipes-putting-it-all-together/"];
const washing: Link = ["Как чистить кофейное оборудование", "Tasty Coffee · обзор", "https://shop.tastycoffee.ru/blog/kak-chistit-kofeynoe-oborudovanie"];
const grinder: Link = ["Уход за профессиональной кофемолкой", "Mahlkönig · инструкция на английском", "https://www.mahlkoenig.com/blogs/news/clean-commercial-coffee-grinders"];
function handbook(page:number, topic:string):Link {
  return [topic, "Seven Miles · учебник на английском, стр. " + page, "https://cdn.shopify.com/s/files/1/0570/1828/6270/files/Seven_Miles_Barista_Handbook.pdf?v=1769468087#page=" + page];
}
function video(title:string,slug:string): Link {
  return [title,"Urnex · видео на английском","https://urnex.com/blog/" + slug];
}

const links:Record<string,Link[]> = {
  espresso:[basics,dial], grind:[dial,recipe], cleaning:[washing,grinder],
  station:[handbook(4,"Как устроена эспрессо-машина")],
  "eq-start":[handbook(4,"Как устроена эспрессо-машина")],
  "eq-grinder":[handbook(6,"Устройство кофемолки")],
  "eq-volume":[basics], "dial-baseline":[dial,recipe],
  "dial-even":[handbook(16,"Почему вода идёт по каналам")],
  "dial-change":[handbook(15,"Изменение помола")],
  "dial-flavour":[dial,recipe],
  "wash-plan":[washing,handbook(25,"Уход за оборудованием")],
  "wash-group":[video("Промывка группы на совместимой машине","cafiza-how-to-backflush")],
  "wash-portafilter":[video("Очистка холдеров и корзин","cafiza-how-to-clean-portafilters-and-filter-baskets")],
  "wash-steam":[video("Уход за паровой трубкой","rinza-alkaline-liquid-how-to-clean-steam-wands")],
  "wash-grinder":[grinder,video("Чистка кофемолки гранулами","biocaf-grinder-cleaning-tablets-how-to-clean-a-coffee-grinder")],
  milk:[handbook(18,"Молоко и микропена")], art:[handbook(22,"Рисунок на кофе")],
  "foam-repeat":[handbook(19,"Взбивание молока")],
  "foam-axis":[handbook(22,"Рисунок на кофе")],
  "taste-language":[handbook(30,"Колесо вкусов")],
};
export function FurtherReading({id}:{id:string}) {
  const sources = links[id];
  if (!sources?.length) return null;
  return <section className="school-reading">
    <h3>Разобрать подробнее</h3>
    {id.startsWith("wash-") && <p>Проверь совместимость с инструкцией своей модели. Средство и режим в видео могут отличаться.</p>}
    {sources.map(([title,note,url]) => <a key={url} target="_blank" rel="noopener noreferrer" href={url}>
      <span>{title}<small>{note}</small></span><ArrowUpRight aria-hidden="true"/>
    </a>)}
  </section>;
}
