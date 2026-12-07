import type { Situacao } from '../api';
import { SITUACAO } from '../formato';

export const Selo = ({ s }: { s: Situacao }) => <span className={`selo selo--${s}`}>{SITUACAO[s]}</span>;
