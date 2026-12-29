import type {Person} from '../lib/schedule';
export function testTeam(): Person[] {
  return Array.from({length:24}, (_,i) => ({
    id: 'p' + i, name: 'Бариста' + String(i+1).padStart(2,'0'), job: 'Бариста', skill: 'barista', email:'', code:'',
  }));
}
