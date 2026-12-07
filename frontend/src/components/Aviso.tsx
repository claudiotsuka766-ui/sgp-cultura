export const Erro = ({ msg }: { msg: string | null }) => msg ? <p className="aviso aviso--erro" role="alert">{msg}</p> : null;
export const Ok = ({ msg }: { msg: string | null }) => msg ? <p className="aviso aviso--ok" role="status">{msg}</p> : null;
