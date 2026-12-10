/**
 * Wrike Project Connector - Agape Sovereign Integration
 */

import { WrikeClient } from '@wrike/client';

export class WrikeConnector {
  private readonly project = 'agape-sovereign';
  
  constructor() {
    const wrike = new WrikeClient({
      authUrl: 'https://auth.wrike.com/v1',
      apiKey: 'your-api-key-here', // Get from Wrike Developer Dashboard
    });
    
    this.client = wrike;
    console.log('Wrike API connected');
  }

  /** Analyze current project for task sync */
  async analyzeProject(): Promise<Array<{ title, dueDate, priority, source: string }>> {
    try {
      const projects = await this.client.listProjects({
        name: 'Agape Sovereign' as const,
        owner: { projectId: 'agape-sovereign.region-nam7' }
      });

      if (!projects.projects.length) {
        console.log('Project not found in Wrike');
        return [];
      }

      console.log(`Found ${projects.projects.length} project(s)`);

      const tasks = projects.projects.map(p => ({
        title: p.name,
        dueDate: p.dueDate || new Date(),
        priority: p.urgency || 'low',
        source: 'wrike'
      }));

      return tasks;
    } catch (error) {
      console.error('Wrike analysis failed:', error);
      return [];
    }
  }

  /** Create a new task from scratch */
  async createTask(): Promise<{ id, title, dueDate, priority, source: string }> {
    try {
      const response = await this.client.createProject({
        name: 'Agape Sovereign Task',
        description: `Synced analysis of ${new Date().toISOString()}`
      });

      return {
        id: response.id.toString(),
        title: response.name,
        dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(), // Tomorrow
        priority: 'medium',
        source: 'wrike'
      };
    } catch (error) {
      console.error('Task creation failed:', error);
      return null;
    }
  }

  /** Update existing task */
  async updateTask(taskId: string, updates: Partial<{ title, dueDate, priority }>): Promise<boolean> {
    try {
      const response = await this.client.updateProject(
        taskId,
        {
          name: updates.title || (response as any).name,
          description: `Updated on ${new Date().toISOString()}`
        }
      );

      return !!response;
    } catch (error) {
      console.error('Task update failed:', error);
      return false;
    }
  }

  /** Get project status from Wrike API */
  async getProjectStatus(): Promise<{ name: string; status: string; urgency: number }> {
    try {
      const response = await this.client.getProjects({
        filters: [
          { property: 'name', operator: '=', value: 'Agape Sovereign' }
        ]
      });

      if (!response.projects || !response.projects.length) {
        throw new Error('No projects found');
      }

      const project = response.projects[0];
      return {
        name: project.name,
        status: project.urgency?.value || 'low',
        urgency: project.urgency?.numericValue || 0
      };
    } catch (error) {
      console.error('Project status failed:', error);
      return { name: '', status: 'unknown', urgency: 0 };
    }
  }

  /** Cleanup old task */
  async cleanupOldTasks(maxDays: number): Promise<Array<{ id, dueDate: string }>> {
    try {
      const tasks = await this.client.listProjects({
        filters: [
          { property: 'name', operator: '=', value: 'Agape Sovereign' },
          { property: 'createdById', operator: '=', value: null }
        ]
      });

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const maxDate = new Date(today.getTime() - maxDays * 24 * 60 * 60 * 1000);

      return tasks.projects
        .map(p => p.dueDate as any)
        .filter(d => d && new Date(d) < maxDate)
        .sort((a, b) => {
          const aTime = new Date(a as any).getTime();
          const bTime = new Date(b as any).getTime();
          return bTime - aTime; // Newest first
        });
    } catch (error) {
      console.error('Cleanup failed:', error);
      return [];
    }
  }
}

export const WrikeConnector: WrikeConnector = {
  instance: new WrikeConnector(),
  methods: { analyzeProject, createTask, updateTask, getProjectStatus, cleanupOldTasks }
};
