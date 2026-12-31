export const HOME_PAGE = {
  title: "HAB",
  color: "var(--dop)",
};

export const PROJECTS = [
  {
    id: "elysium",
    title: "ElySium",
    description: "Трекер кино и подбор с друзьями",
    icon: "🎬",
    path: "/elysium",
    color: "var(--elysium)",
    disabled: false,
  },
  {
    id: "yousium",
    title: "YouSium",
    description: "Трекер и видео на YouTube",
    icon: "▶️",
    path: "/yousium",
    color: "var(--yousium)",
    disabled: false,
  },
  {
    id: "cluedo",
    title: "ClueSium",
    description: "Интерактивная таблица для Cluedo",
    icon: "🕵️",
    path: "/cluedo",
    color: "var(--cluedo)",
    disabled: false,
  },
  {
    id: "buckshot",
    title: "BuckSium",
    description: "Помощник для подсчета патронов",
    icon: "🔫",
    path: "/buckshot",
    color: "var(--buckshot)",
    disabled: false,
  },
  {
    id: "lmsium",
    title: "LMSium",
    description: "Расписание и задачи в одном месте",
    icon: "📌",
    path: "/lmsium",
    color: "var(--lmsium)",
    disabled: false,
  },
  {
    id: "soon",
    title: "Скоро",
    description: "Новые проекты появятся здесь",
    icon: "✨",
    path: null,
    color: null,
    disabled: true,
  },
];

export function getPageInfo(pathname) {
  if (pathname === "/") {
    return { ...HOME_PAGE, project: null };
  }

  const project = PROJECTS.find((p) => p.path && pathname.startsWith(p.path));

  return project
    ? {
        title: project.title,
        color: project.color,
        project: project.id,
      }
    : { ...HOME_PAGE, project: null };
}
