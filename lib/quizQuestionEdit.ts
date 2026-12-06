import { Question } from './types';

/** Preserve the quiz's shuffled order for text-only edits; reset answers if choices change. */
export function applyQuizQuestionEdit(displayed: Question, original: Question, updated: Question): { question: Question; resetAnswer: boolean } {
  const resetAnswer = original.answer !== updated.answer ||
    original.options.length !== updated.options.length ||
    original.options.some((option, i) => option !== updated.options[i]);
  return {
    question: resetAnswer
      ? { ...displayed, question: updated.question, options: [...updated.options], answer: updated.answer, explanation: updated.explanation }
      : { ...displayed, question: updated.question, explanation: updated.explanation },
    resetAnswer,
  };
}
