import { getBPStatus } from "./src/utils.ts";

/**
 * Modo local da VitalIA.
 *
 * Gera o resumo e as dicas de saúde sem usar nenhum serviço externo nem chave
 * de API. As regras abaixo seguem orientações gerais de saúde (classificação
 * da pressão, faixas de IMC, sono, atividade física e adesão ao tratamento) e
 * servem apenas como apoio. Não diagnosticam nem prescrevem.
 */

export interface LocalAiReading {
  systolic: number;
  diastolic: number;
  pulse: number;
  timestamp: number;
}

export interface LocalAiTip {
  title: string;
  content: string;
  category: string;
}

export interface LocalAiOptions {
  bmi?: number | null;
  hasActiveMedication?: boolean;
  seed?: number;
}

type Severity = 0 | 1 | 2 | 3 | 4;

function severityOf(systolic: number, diastolic: number): Severity {
  switch (getBPStatus(systolic, diastolic).status) {
    case "crisis":
      return 4;
    case "high-stage-2":
      return 3;
    case "high-stage-1":
      return 2;
    case "elevated":
      return 1;
    default:
      return 0;
  }
}

function mean(values: number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function pick<T>(items: T[], seed: number): T {
  const index = ((seed % items.length) + items.length) % items.length;
  return items[index];
}

function describeChange(diff: number): string {
  if (diff === 0) return "ficou igual";
  return `${diff > 0 ? "subiu" : "caiu"} ${Math.abs(diff)} mmHg`;
}

export function generateLocalInsight(readings: LocalAiReading[], now: number = Date.now()): string {
  if (readings.length === 0) return "";

  const latest = readings[0];
  const status = getBPStatus(latest.systolic, latest.diastolic);
  const count = readings.length;
  const paragraphs: string[] = [];

  const openingByStatus: Record<string, string> = {
    normal: `Sua leitura mais recente, de ${latest.systolic}/${latest.diastolic} mmHg, está na faixa normal. Ótimo trabalho em manter o acompanhamento!`,
    elevated: `Sua leitura mais recente, de ${latest.systolic}/${latest.diastolic} mmHg, está levemente elevada. Vale reforçar os bons hábitos e continuar medindo com regularidade.`,
    "high-stage-1": `Sua leitura mais recente, de ${latest.systolic}/${latest.diastolic} mmHg, está na faixa de hipertensão estágio 1. Continue registrando e converse com seu médico sobre esses números.`,
    "high-stage-2": `Sua leitura mais recente, de ${latest.systolic}/${latest.diastolic} mmHg, está na faixa de hipertensão estágio 2. O ideal é avaliar esses números com um profissional de saúde.`,
    crisis: `Sua leitura mais recente, de ${latest.systolic}/${latest.diastolic} mmHg, está na faixa de crise hipertensiva. Procure atendimento médico agora, principalmente se estiver com dor no peito, falta de ar, dor de cabeça forte, fraqueza ou alteração na visão.`,
  };

  const introduction = count === 1 ? "Analisei sua última medição." : `Analisei suas últimas ${count} medições.`;
  paragraphs.push(`${introduction} ${openingByStatus[status.status] ?? openingByStatus.normal}`);

  if (status.status !== "crisis") {
    if (count >= 2) {
      const avgSys = Math.round(mean(readings.map((r) => r.systolic)));
      const avgDia = Math.round(mean(readings.map((r) => r.diastolic)));
      const avgStatus = getBPStatus(avgSys, avgDia);
      paragraphs.push(`A média desse período ficou em ${avgSys}/${avgDia} mmHg (${avgStatus.label.toLowerCase()}).`);
    }

    if (count >= 4) {
      const recent = readings.slice(0, 3);
      const previous = readings.slice(3, 6);
      const diffSys = Math.round(
        mean(recent.map((r) => r.systolic)) - mean(previous.map((r) => r.systolic))
      );
      const diffDia = Math.round(
        mean(recent.map((r) => r.diastolic)) - mean(previous.map((r) => r.diastolic))
      );

      const detail = `${describeChange(diffSys)} na sistólica e ${describeChange(diffDia)} na diastólica`;
      if (diffSys >= 5 || diffDia >= 5) {
        paragraphs.push(
          `A tendência recente é de alta: a média das últimas 3 medições ${detail} em relação às anteriores.`
        );
      } else if (diffSys <= -5 || diffDia <= -5) {
        paragraphs.push(
          `A tendência recente é de queda: a média das últimas 3 medições ${detail} em relação às anteriores.`
        );
      } else {
        paragraphs.push("A tendência recente está estável em relação às medições anteriores.");
      }
    }

    const notes: string[] = [];
    if (latest.pulse > 100) {
      notes.push(
        `Seu pulso mais recente foi de ${latest.pulse} bpm, acima de 100. Se isso se repetir em repouso, vale comentar com seu médico.`
      );
    } else if (latest.pulse < 50) {
      notes.push(
        `Seu pulso mais recente foi de ${latest.pulse} bpm, abaixo de 50. Em atletas isso pode ser normal; caso contrário, vale comentar com seu médico.`
      );
    }

    const daysSince = Math.floor((now - latest.timestamp) / 86_400_000);
    if (daysSince >= 7) {
      notes.push(
        `Faz ${plural(daysSince, "dia", "dias")} desde a última medição registrada. Que tal medir a pressão hoje para manter o acompanhamento em dia?`
      );
    }

    if (notes.length > 0) paragraphs.push(notes.join(" "));
  }

  paragraphs.push(
    "Lembrete: esta análise é gerada automaticamente a partir dos seus registros e não substitui uma consulta médica."
  );

  return paragraphs.join("\n\n");
}

export function generateLocalTips(
  readings: LocalAiReading[],
  options: LocalAiOptions = {}
): LocalAiTip[] {
  const seed = options.seed ?? 0;
  const latest = readings[0];
  const hasReadings = Boolean(latest);
  const bmi =
    typeof options.bmi === "number" && Number.isFinite(options.bmi) ? options.bmi : null;

  let level: Severity = 0;
  if (latest) {
    const avgSys = mean(readings.map((r) => r.systolic));
    const avgDia = mean(readings.map((r) => r.diastolic));
    const worst = Math.max(
      severityOf(latest.systolic, latest.diastolic),
      severityOf(avgSys, avgDia)
    );
    level = worst as Severity;
  }

  const food: LocalAiTip[] = [];
  if (bmi !== null && bmi >= 25) {
    food.push({
      category: "Alimentação",
      title: "Peso e pressão andam juntos",
      content:
        "Perder de 5% a 10% do peso já costuma ajudar a baixar a pressão. Foque em mudanças pequenas e sustentáveis, com acompanhamento profissional.",
    });
  }
  if (bmi !== null && bmi < 18.5) {
    food.push({
      category: "Alimentação",
      title: "Energia e nutrientes em dia",
      content:
        "Seu IMC mais recente ficou abaixo de 18,5. Vale conversar com um nutricionista para ajustar a alimentação e ganhar peso com saúde.",
    });
  }
  if (level >= 2) {
    food.push({
      category: "Alimentação",
      title: "Reduza o sódio aos poucos",
      content:
        "A recomendação geral é ficar abaixo de 5 g de sal por dia (cerca de uma colher de chá). Boa parte vem de alimentos industrializados, como embutidos, molhos prontos e salgadinhos.",
    });
    food.push({
      category: "Alimentação",
      title: "Conheça o estilo DASH",
      content:
        "A dieta DASH, rica em frutas, verduras, grãos integrais e laticínios com pouca gordura, é conhecida por ajudar a controlar a pressão. Comece trocando um lanche salgado por uma fruta.",
    });
  } else {
    food.push({
      category: "Alimentação",
      title: "Prato colorido, pressão mais tranquila",
      content:
        "Monte metade do prato com verduras e legumes e prefira comida fresca aos industrializados. Um pouco menos de sal já faz diferença na pressão.",
    });
    food.push({
      category: "Alimentação",
      title: "Menos sal, mais sabor",
      content:
        "Alho, cebola, limão e ervas substituem bem o sal no tempero. Evite temperos prontos e embutidos, que escondem bastante sódio.",
    });
  }

  const exercise: LocalAiTip[] = [];
  if (level >= 4) {
    exercise.push({
      category: "Exercícios",
      title: "Adie o exercício intenso",
      content:
        "Com a pressão muito alta, procure avaliação médica antes de fazer exercícios. Caminhadas leves podem ser combinadas com o profissional que avaliar você.",
    });
  } else if (level >= 2) {
    exercise.push({
      category: "Exercícios",
      title: "Exercício com segurança",
      content:
        "Atividade aeróbica leve a moderada, como caminhada, costuma ajudar a baixar a pressão. Comece devagar, pare se sentir tontura ou dor no peito e converse com seu médico antes de exercícios mais puxados.",
    });
    exercise.push({
      category: "Exercícios",
      title: "Constância vale mais que intensidade",
      content:
        "Caminhe de 20 a 30 minutos em ritmo confortável, cinco vezes por semana, se seu médico liberar. Se preferir, divida em três caminhadas de 10 minutos.",
    });
  } else {
    exercise.push({
      category: "Exercícios",
      title: "Movimento em dia",
      content:
        "Caminhe rápido por 30 minutos, cinco vezes por semana, ou divida em três caminhadas de 10 minutos. Se puder, inclua dois dias de exercícios de força.",
    });
    exercise.push({
      category: "Exercícios",
      title: "Mexa o corpo no dia a dia",
      content:
        "Subir escadas, descer um ponto antes e caminhar depois do almoço já somam minutos de atividade. O ideal é sair do sedentarismo aos poucos.",
    });
  }

  const sleep: LocalAiTip[] = [
    {
      category: "Sono",
      title: "Sono de 7 a 9 horas",
      content:
        "Dormir pouco ou mal pode mexer com a pressão no dia seguinte. Tente deitar e acordar em horários parecidos todos os dias.",
    },
    {
      category: "Sono",
      title: "Rotina que ajuda a dormir",
      content:
        "Desligue as telas uma hora antes de deitar, deixe o quarto escuro e silencioso e evite café e bebidas com cafeína no fim da tarde.",
    },
    {
      category: "Sono",
      title: "Ronco alto merece atenção",
      content:
        "Ronco forte e sono interrompido podem indicar apneia, que dificulta o controle da pressão. Se isso acontece com você, comente com um profissional de saúde.",
    },
  ];

  const stress: LocalAiTip[] = [
    {
      category: "Estresse",
      title: "Respiração para acalmar",
      content:
        "Experimente respirar fundo algumas vezes ao dia: inspire contando até 4, segure por 7 e solte devagar por 8. Poucos minutos já ajudam a relaxar.",
    },
    {
      category: "Estresse",
      title: "Pausas que fazem bem",
      content:
        "Reserve de 5 a 10 minutos por dia para algo que te relaxe: caminhar, ouvir música, alongar ou conversar com quem você gosta.",
    },
    {
      category: "Estresse",
      title: "Estresse e pressão",
      content:
        "O estresse não é o único culpado pela pressão alta, mas pode piorar o quadro. Se a rotina está pesada, considere pedir apoio a um profissional de saúde mental.",
    },
  ];

  const general: LocalAiTip[] = [];
  if (!hasReadings) {
    general.push({
      category: "Geral",
      title: "Comece registrando suas medições",
      content:
        "Assim que você tiver algumas medições, estas dicas ficam mais personalizadas. Meça a pressão sentado, após 5 minutos de repouso, e anote os números.",
    });
  } else if (level >= 4) {
    general.push({
      category: "Geral",
      title: "Procure atendimento agora",
      content:
        "Sua última leitura está na faixa de crise (180/120 mmHg ou mais). Procure um pronto-socorro ou serviço de saúde imediatamente, principalmente se houver dor no peito, falta de ar, dor de cabeça forte, fraqueza ou alteração na visão.",
    });
  } else {
    const adherence: LocalAiTip = {
      category: "Geral",
      title: "Remédios em dia",
      content:
        "Tome os medicamentos nos horários combinados e avise seu médico se sentir efeitos colaterais. Nunca altere doses nem interrompa o tratamento por conta própria.",
    };

    let primary: LocalAiTip;
    if (level === 3) {
      primary = {
        category: "Geral",
        title: "Agende uma consulta",
        content:
          "Pressões repetidamente acima de 140/90 mmHg merecem avaliação médica. Leve seus registros na próxima consulta e não comece, pare ou troque medicamentos por conta própria.",
      };
    } else if (level === 2) {
      primary = {
        category: "Geral",
        title: "Leve seus números ao médico",
        content:
          "Na hipertensão estágio 1, a avaliação médica define se bastam mudanças de hábitos ou se há indicação de tratamento. Continue registrando suas medições e leve os dados na consulta.",
      };
    } else if (level === 1) {
      primary = {
        category: "Geral",
        title: "Continue monitorando",
        content:
          "A pressão elevada costuma não dar sintomas. Meça em horários parecidos, sentado e em repouso por 5 minutos, e anote tudo para mostrar ao seu médico.",
      };
    } else {
      primary = {
        category: "Geral",
        title: "Mantenha a boa fase",
        content:
          "Continue medindo a pressão com regularidade, mesmo estando bem. A pressão alta costuma ser silenciosa, e o acompanhamento é o que protege você.",
      };
    }

    if (options.hasActiveMedication && level <= 2) {
      general.push(pick([primary, adherence], seed + 4));
    } else {
      general.push(primary);
    }
  }

  return [
    pick(food, seed),
    pick(exercise, seed + 1),
    pick(sleep, seed + 2),
    pick(stress, seed + 3),
    pick(general, seed + 4),
  ];
}
