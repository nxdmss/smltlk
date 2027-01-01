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
    <h3>Собери сдачу</h3>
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
    "Готово! Партия без даты снята. Впереди печенье с ближайшим сроком, за ним — с более поздним.",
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
    <h3>Расставь партии</h3>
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
  [27,"Баланс! Повтори пролив и проверь вкус ещё раз."],
  [32,"Немного медленно. В послевкусии появилась сухость."],
  [37,"Очень медленно. Горечь перебивает сладость."],
] as const;
function GrindPractice() {
  const [index,setIndex] = useState(0);
  const [seconds,taste] = shots[index];
  return <section className="practice-box">
    <h3>Настрой пролив</h3>
    <p>Учебная цель — 25–30 секунд. Доза и выход постоянны. Измени помол и сравни чашки.</p>
    <div className="trial-shot" role="status">
      <b>{seconds} с</b><span>{taste}</span>
    </div>
    <div className="drill-keys">
      <button disabled={!index} onClick={() => setIndex(index-1)}>Крупнее</button>
      <button disabled={index === shots.length-1} onClick={() => setIndex(index+1)}>Мельче</button>
    </div>
    <div className="practice-status">
      {index === 2 ? <b><Check/>В цель</b> : <span>На баре сверяйся с рецептом зерна.</span>}
      <button onClick={() => setIndex(index < 3 ? 4 : 0)}><RotateCcw/>Другая проба</button>
    </div>
  </section>;
}

export function Practice({id}: {id:string}) {
  if (id === "payment") return <CashPractice/>;
  if (id === "display") return <DisplayPractice/>;
  if (id === "grind") return <GrindPractice/>;
  return null;
}
