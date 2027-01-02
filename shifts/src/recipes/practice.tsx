import { useState } from "react";
import { ArrowRight, Check, RotateCcw } from "lucide-react";

const changeCases = [[650,1000], [370,500], [780,1000], [1140,2000]];

function CashPractice() {
  const [index,setIndex] = useState(0);
  const [amount,setAmount] = useState(0);
  const [total,bill] = changeCases[index];
  const target = bill - total;
  const done = amount === target;
  return <section className="practice-box">
    <h3>Расчёт сдачи</h3>
    <p>Заказ на {total} ₽. Гость даёт {bill} ₽. Нажимай на номиналы, пока не наберёшь нужную сумму.</p>
    <div className="drill-keys">
      {[500,200,100,50,10].map(n => <button key={n} disabled={amount >= target} onClick={() => setAmount(amount+n)}>{n} ₽</button>)}
    </div>
    <div className="practice-status">
      <b role="status">{done ? "Верно" : amount > target ? "Перебор" : "Собрано"} · {amount} ₽</b>
      {done ? <button onClick={() => {setAmount(0);setIndex((index+1)%changeCases.length);}}>Ещё заказ<ArrowRight/></button>
        : <button disabled={!amount} onClick={() => setAmount(0)}><RotateCcw/>Сбросить</button>}
    </div>
  </section>;
}

const lots = ["До 15 мая", "Без даты", "До 13 мая"];
const order = [1,2,0];
const placement = ["Снято", "Впереди", "Позади"];
function DisplayPractice() {
  const [step,setStep] = useState(0);
  const [hint,setHint] = useState("");
  const tasks = [
    "Сегодня 12 мая. На витрине три партии одного печенья. Какую уберёшь с продажи до проверки?",
    "Какую из оставшихся партий поставишь ближе к гостю?",
    "Выбери партию для заднего ряда.",
    "Партия без даты снята. Впереди печенье с ближайшим сроком, за ним — с более поздним.",
  ];
  function select(index:number) {
    if (order[step] !== index) {
      setHint(!step ? "У этой партии срок известен и ещё не истёк." : "У другой партии срок истекает раньше.");
      return;
    }
    setStep(step+1);
    setHint("");
  }
  return <section className="practice-box">
    <h3>Ротация на витрине</h3>
    <p aria-live="polite">{tasks[step]}</p>
    <div className="drill-keys">
      {lots.map((label,i) => {
        const used = order.indexOf(i) < step;
        return <button key={label} disabled={used} onClick={() => select(i)}>
          {label}{used && <span>{placement[order.indexOf(i)]}</span>}
        </button>;
      })}
    </div>
    <div className="practice-status">
      <b role="status">{hint || (step === order.length ? "Витрина готова" : "Шаг " + (step + 1) + " из 3")}</b>
      <button onClick={() => {setStep(0);setHint("");}}><RotateCcw/>Заново</button>
    </div>
  </section>;
}

// Illustrative samples, not calibration values for the shop's equipment.
const shots = [
  [17,"Очень быстро. Водянистая чашка с резкой кислотностью."],
  [22,"Пока быстро. Чашке не хватает плотности."],
  [27,"Вкус сбалансирован. Повтори пролив и проверь вкус ещё раз."],
  [32,"Немного медленно. В послевкусии появилась сухость."],
  [37,"Очень медленно. Горечь перебивает сладость."],
] as const;
function GrindPractice() {
  const [index,setIndex] = useState(0);
  const [seconds,taste] = shots[index];
  return <section className="practice-box">
    <h3>Настройка пролива</h3>
    <p>Учебная цель — 25–30 секунд. Доза и выход постоянны. Измени помол и сравни чашки.</p>
    <div className="trial-shot" role="status">
      <b>{seconds} с</b><span>{taste}</span>
    </div>
    <div className="drill-keys">
      <button disabled={!index} onClick={() => setIndex(index-1)}>Крупнее</button>
      <button disabled={index === shots.length-1} onClick={() => setIndex(index+1)}>Мельче</button>
    </div>
    <div className="practice-status">
      {index === 2 ? <b><Check/>В пределах нормы</b> : <span>На баре сверяйся с рецептом зерна.</span>}
      <button onClick={() => setIndex(index < 3 ? 4 : 0)}><RotateCcw/>Другая проба</button>
    </div>
  </section>;
}

function decimal(value:string) {
  const clean = value.trim().replace(",",".");
  return /^\d+(\.\d+)?$/.test(clean) && Number(clean)>0 ? Number(clean) : undefined;
}
const showNumber = (n:number) => Number(n.toFixed(2)).toLocaleString("ru-RU");

function DoseSeries() {
  const [values,set] = useState(["","",""]);
  const weights = values.map(decimal);
  const ready = weights.every((n):n is number => n !== undefined && n <= 200);
  return <section className="practice-box">
    <h3>Три выдачи подряд</h3>
    <p>Взвесь три порции при одной настройке. Введи массу каждой в граммах и сравни разброс с допуском точки.</p>
    <div className="school-values">
      {values.map((v,i) => <label key={i}>Доза {i+1}
        <input type="text" inputMode="decimal" maxLength={6} placeholder="г" value={v}
          onChange={e => set(values.map((old,j) => i===j ? e.target.value : old))}/>
      </label>)}
    </div>
    <div className="practice-status">
      <b role="status">{ready ? "Среднее " + showNumber(weights.reduce((a,b) => a+b,0)/3) +
        " г · Разброс " + showNumber(Math.max(...weights)-Math.min(...weights)) + " г"
        : values.every(Boolean) ? "Проверь массы порций" : "Заполни три поля"}</b>
      <button onClick={() => set(["","",""])}><RotateCcw/>Сбросить</button>
    </div>
  </section>;
}

function RecipeDrill({filter}:{filter:boolean}) {
  const [round,cycle] = useState(0);
  const [answer,set] = useState("");
  const [tested,check] = useState(false);
  const cases = filter ? [[250,60],[300,60],[500,55],[400,65]] : [[18,2],[17,2],[19,2.1],[20,1.8]];
  const [amount,rate] = cases[round];
  const target = amount * rate / (filter ? 1000 : 1);
  const correct = tested && Math.abs((decimal(answer) ?? -1)-target)<.001;
  return <section className="practice-box">
    <h3>{filter ? "Пересчитай рецепт фильтра" : "Рассчитай выход эспрессо"}</h3>
    <p>{filter ? "Для тренировки возьми " + rate + " г кофе на 1 л воды. Сколько граммов кофе нужно на " + amount + " мл воды?"
      : "Доза " + amount + " г. Сколько граммов напитка нужно получить при соотношении 1 к " + showNumber(rate) + "?"}</p>
    <div className="school-values">
      <label>{filter ? "Кофе, г" : "Выход, г"}<input inputMode="decimal" maxLength={6} value={answer} placeholder="г"
        onChange={e => { set(e.target.value); check(false); }}/></label>
      {correct ? <button onClick={() => {cycle((round+1)%cases.length);check(false);set("");}}>Ещё пример</button>
        : <button disabled={!answer} onClick={() => check(true)}>Проверить расчёт</button>}
    </div>
    {tested && <p role="status">{correct ? "Верно, " + showNumber(target) + " г." : filter ?
      "Умножь норму на объём в миллилитрах и раздели на 1000." : "Умножь дозу на второе число в соотношении."}</p>}
  </section>;
}

export function Practice({id}: {id:string}) {
  if (id === "eq-dose") return <DoseSeries/>;
  if (id === "dial-baseline" || id === "brew-plan") return <RecipeDrill filter={id === "brew-plan"}/>;
  if (id === "payment") return <CashPractice/>;
  if (id === "display") return <DisplayPractice/>;
  if (id === "grind") return <GrindPractice/>;
  return null;
}
