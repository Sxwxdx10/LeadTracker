import type { AxiosError } from 'axios';

/**
 * Vrai si la requête n'a reçu aucune réponse : page quittée pendant l'appel ou réseau coupé.
 * Le serveur n'a donc rien refusé, et la session ne doit pas être effacée.
 */
export function hasNoResponse(error: unknown): boolean {
  const axiosError = error as Partial<AxiosError> | undefined;
  return axiosError?.isAxiosError === true && !axiosError.response;
}

/** Vrai si le serveur a refusé la requête (4xx) : rien n'a été enregistré. */
export function isRefusal(error: unknown): boolean {
  const status = (error as Partial<AxiosError> | undefined)?.response?.status;
  return status !== undefined && status >= 400 && status < 500;
}
