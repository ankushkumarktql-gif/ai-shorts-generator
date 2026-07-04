import { ShortItem } from "@/components/ui/short-card";

// In-memory mock database for development
let mockProjects: ShortItem[] = [
  {
    id: "proj-1",
    title: "10 Mind-Bending Space Facts",
    duration: "0:45",
    status: "completed",
    timestamp: "2 hours ago",
    youtubeUrl: "https://youtube.com/watch?v=mockspace1",
    videoUrl: "https://assets.mixkit.co/videos/preview/mixkit-stars-in-space-background-1611-large.mp4",
    posterUrl: "https://images.unsplash.com/photo-1506318137071-a8e063b4bec0?q=80&w=400",
  },
  {
    id: "proj-2",
    title: "Why AI Coding is Exploding",
    duration: "0:30",
    status: "completed",
    timestamp: "1 day ago",
    youtubeUrl: "https://youtube.com/watch?v=mockai2",
    videoUrl: "https://assets.mixkit.co/videos/preview/mixkit-matrix-style-computer-code-42867-large.mp4",
    posterUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=400",
  },
];

export const getProjects = () => {
  return mockProjects;
};

export const addProject = (project: Omit<ShortItem, "id" | "timestamp">) => {
  const newProject: ShortItem = {
    ...project,
    id: `proj-${Math.random().toString(36).substring(2, 9)}`,
    timestamp: "Just now",
  };
  mockProjects = [newProject, ...mockProjects];
  return newProject;
};

export const updateProjectStatus = (id: string, status: ShortItem["status"], videoUrl?: string) => {
  mockProjects = mockProjects.map((p) => {
    if (p.id === id) {
      return { ...p, status, videoUrl: videoUrl || p.videoUrl };
    }
    return p;
  });
};

export const deleteProject = (id: string) => {
  mockProjects = mockProjects.filter((p) => p.id !== id);
  return true;
};
