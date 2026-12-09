import type { Situacao, StatusProcesso } from '../api';
import { SITUACAO, STATUS } from '../formato';

export const Selo = ({ s }: { s: Situacao }) => <span className={`selo selo--${s}`}>{SITUACAO[s]}</span>;

export const SeloStatus = ({ s }: { s: StatusProcesso }) => <span className={`selo selo--status selo--${s}`}>{STATUS[s]}</span>;
