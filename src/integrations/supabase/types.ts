export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      advisors: {
        Row: {
          availability_status: string
          avatar_url: string | null
          bio: string
          created_at: string
          expertise: Json
          full_name: string
          geography: string | null
          id: string
          is_active: boolean
          jobs_completed: number
          linkedin_url: string | null
          min_founder_score: number
          rating: number
          review_price_usd: number
          updated_at: string
          user_id: string | null
          verified: boolean
        }
        Insert: {
          availability_status?: string
          avatar_url?: string | null
          bio?: string
          created_at?: string
          expertise?: Json
          full_name: string
          geography?: string | null
          id: string
          is_active?: boolean
          jobs_completed?: number
          linkedin_url?: string | null
          min_founder_score?: number
          rating?: number
          review_price_usd?: number
          updated_at?: string
          user_id?: string | null
          verified?: boolean
        }
        Update: {
          availability_status?: string
          avatar_url?: string | null
          bio?: string
          created_at?: string
          expertise?: Json
          full_name?: string
          geography?: string | null
          id?: string
          is_active?: boolean
          jobs_completed?: number
          linkedin_url?: string | null
          min_founder_score?: number
          rating?: number
          review_price_usd?: number
          updated_at?: string
          user_id?: string | null
          verified?: boolean
        }
        Relationships: []
      }
      articles: {
        Row: {
          amount_usd: number | null
          author_name: string | null
          body: string | null
          category: string
          created_at: string
          excerpt: string | null
          id: string
          image_url: string | null
          is_active: boolean
          is_featured: boolean
          is_native: boolean
          likes_count: number
          posted_by_name: string | null
          posted_by_role: string | null
          read_time_minutes: number | null
          source_name: string | null
          tags: Json
          title: string
          updated_at: string
          url: string | null
          views_count: number
        }
        Insert: {
          amount_usd?: number | null
          author_name?: string | null
          body?: string | null
          category?: string
          created_at?: string
          excerpt?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_featured?: boolean
          is_native?: boolean
          likes_count?: number
          posted_by_name?: string | null
          posted_by_role?: string | null
          read_time_minutes?: number | null
          source_name?: string | null
          tags?: Json
          title: string
          updated_at?: string
          url?: string | null
          views_count?: number
        }
        Update: {
          amount_usd?: number | null
          author_name?: string | null
          body?: string | null
          category?: string
          created_at?: string
          excerpt?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_featured?: boolean
          is_native?: boolean
          likes_count?: number
          posted_by_name?: string | null
          posted_by_role?: string | null
          read_time_minutes?: number | null
          source_name?: string | null
          tags?: Json
          title?: string
          updated_at?: string
          url?: string | null
          views_count?: number
        }
        Relationships: []
      }
      credit_transactions: {
        Row: {
          amount: number
          created_at: string
          description: string
          feature: string | null
          id: string
          user_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          description: string
          feature?: string | null
          id?: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          description?: string
          feature?: string | null
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      crm_investors: {
        Row: {
          amount: string | null
          created_at: string
          email: string | null
          id: string
          investor_listing_id: string | null
          last_contact: string | null
          match_rationale: string | null
          name: string
          notes: string | null
          organization: string
          portfolio_benchmarks: Json
          primary_contact: Json | null
          relevance_score: number | null
          scouts: Json
          stage_id: string
          updated_at: string
          user_id: string
          verification_status: string | null
          website: string | null
        }
        Insert: {
          amount?: string | null
          created_at?: string
          email?: string | null
          id?: string
          investor_listing_id?: string | null
          last_contact?: string | null
          match_rationale?: string | null
          name: string
          notes?: string | null
          organization?: string
          portfolio_benchmarks?: Json
          primary_contact?: Json | null
          relevance_score?: number | null
          scouts?: Json
          stage_id?: string
          updated_at?: string
          user_id?: string
          verification_status?: string | null
          website?: string | null
        }
        Update: {
          amount?: string | null
          created_at?: string
          email?: string | null
          id?: string
          investor_listing_id?: string | null
          last_contact?: string | null
          match_rationale?: string | null
          name?: string
          notes?: string | null
          organization?: string
          portfolio_benchmarks?: Json
          primary_contact?: Json | null
          relevance_score?: number | null
          scouts?: Json
          stage_id?: string
          updated_at?: string
          user_id?: string
          verification_status?: string | null
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_investors_investor_listing_id_fkey"
            columns: ["investor_listing_id"]
            isOneToOne: false
            referencedRelation: "investor_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_stages: {
        Row: {
          color: string
          created_at: string
          id: string
          name: string
          order_index: number
          stage_id: string
          user_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          id?: string
          name: string
          order_index?: number
          stage_id: string
          user_id?: string
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          name?: string
          order_index?: number
          stage_id?: string
          user_id?: string
        }
        Relationships: []
      }
      dataroom_shares: {
        Row: {
          allowed_file_ids: Json
          created_at: string
          expires_at: string | null
          id: string
          investor_email: string | null
          investor_firm: string | null
          investor_name: string | null
          is_active: boolean
          label: string | null
          last_viewed_at: string | null
          requires_nda: boolean
          token: string
          total_views: number
          user_id: string
          visible_sections: Json
        }
        Insert: {
          allowed_file_ids?: Json
          created_at?: string
          expires_at?: string | null
          id?: string
          investor_email?: string | null
          investor_firm?: string | null
          investor_name?: string | null
          is_active?: boolean
          label?: string | null
          last_viewed_at?: string | null
          requires_nda?: boolean
          token?: string
          total_views?: number
          user_id?: string
          visible_sections?: Json
        }
        Update: {
          allowed_file_ids?: Json
          created_at?: string
          expires_at?: string | null
          id?: string
          investor_email?: string | null
          investor_firm?: string | null
          investor_name?: string | null
          is_active?: boolean
          label?: string | null
          last_viewed_at?: string | null
          requires_nda?: boolean
          token?: string
          total_views?: number
          user_id?: string
          visible_sections?: Json
        }
        Relationships: []
      }
      dataroom_views: {
        Row: {
          created_at: string
          duration_seconds: number | null
          event: string
          files_viewed: Json
          id: string
          share_id: string
          viewer_email: string | null
          viewer_name: string | null
        }
        Insert: {
          created_at?: string
          duration_seconds?: number | null
          event?: string
          files_viewed?: Json
          id?: string
          share_id: string
          viewer_email?: string | null
          viewer_name?: string | null
        }
        Update: {
          created_at?: string
          duration_seconds?: number | null
          event?: string
          files_viewed?: Json
          id?: string
          share_id?: string
          viewer_email?: string | null
          viewer_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dataroom_views_share_id_fkey"
            columns: ["share_id"]
            isOneToOne: false
            referencedRelation: "dataroom_shares"
            referencedColumns: ["id"]
          },
        ]
      }
      founder_icp: {
        Row: {
          created_at: string
          max_check_size: number | null
          min_check_size: number | null
          target_geographies: Json
          target_sectors: Json
          target_stages: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          max_check_size?: number | null
          min_check_size?: number | null
          target_geographies?: Json
          target_sectors?: Json
          target_stages?: Json
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          max_check_size?: number | null
          min_check_size?: number | null
          target_geographies?: Json
          target_sectors?: Json
          target_stages?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      investor_listings: {
        Row: {
          ai_verified: boolean
          amount_display: string | null
          application_url: string | null
          category: string
          contact_email: string | null
          contact_name: string | null
          contact_title: string | null
          created_at: string
          deadline: string | null
          description: string | null
          eligibility_criteria: string | null
          founder_type_focus: Json
          geography_focus: Json
          hidden_gem: boolean
          id: string
          is_ai_generated: boolean
          is_impact: boolean
          is_rolling: boolean
          linkedin_url: string | null
          max_check_size: number | null
          min_check_size: number | null
          name: string
          organization: string | null
          portfolio_companies: Json
          sector_focus_json: Json
          stage_focus: Json
          status: string
          updated_at: string
          website: string | null
        }
        Insert: {
          ai_verified?: boolean
          amount_display?: string | null
          application_url?: string | null
          category?: string
          contact_email?: string | null
          contact_name?: string | null
          contact_title?: string | null
          created_at?: string
          deadline?: string | null
          description?: string | null
          eligibility_criteria?: string | null
          founder_type_focus?: Json
          geography_focus?: Json
          hidden_gem?: boolean
          id?: string
          is_ai_generated?: boolean
          is_impact?: boolean
          is_rolling?: boolean
          linkedin_url?: string | null
          max_check_size?: number | null
          min_check_size?: number | null
          name: string
          organization?: string | null
          portfolio_companies?: Json
          sector_focus_json?: Json
          stage_focus?: Json
          status?: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          ai_verified?: boolean
          amount_display?: string | null
          application_url?: string | null
          category?: string
          contact_email?: string | null
          contact_name?: string | null
          contact_title?: string | null
          created_at?: string
          deadline?: string | null
          description?: string | null
          eligibility_criteria?: string | null
          founder_type_focus?: Json
          geography_focus?: Json
          hidden_gem?: boolean
          id?: string
          is_ai_generated?: boolean
          is_impact?: boolean
          is_rolling?: boolean
          linkedin_url?: string | null
          max_check_size?: number | null
          min_check_size?: number | null
          name?: string
          organization?: string | null
          portfolio_companies?: Json
          sector_focus_json?: Json
          stage_focus?: Json
          status?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: []
      }
      login_history: {
        Row: {
          id: string
          provider: string
          signed_in_at: string
          user_id: string
        }
        Insert: {
          id?: string
          provider?: string
          signed_in_at?: string
          user_id?: string
        }
        Update: {
          id?: string
          provider?: string
          signed_in_at?: string
          user_id?: string
        }
        Relationships: []
      }
      networking_events: {
        Row: {
          category: string
          confirmed_attendees: string | null
          created_at: string
          date_time: string
          description: string | null
          event_date: string | null
          event_end_date: string | null
          id: string
          is_active: boolean
          is_virtual: boolean
          key_investors: string | null
          link: string
          location: string
          organizer: string | null
          price_display: string | null
          registration_deadline: string | null
          source_platform: string | null
          speakers: Json
          tips: string | null
          title: string
          updated_at: string
          venue: string | null
        }
        Insert: {
          category?: string
          confirmed_attendees?: string | null
          created_at?: string
          date_time: string
          description?: string | null
          event_date?: string | null
          event_end_date?: string | null
          id?: string
          is_active?: boolean
          is_virtual?: boolean
          key_investors?: string | null
          link: string
          location: string
          organizer?: string | null
          price_display?: string | null
          registration_deadline?: string | null
          source_platform?: string | null
          speakers?: Json
          tips?: string | null
          title: string
          updated_at?: string
          venue?: string | null
        }
        Update: {
          category?: string
          confirmed_attendees?: string | null
          created_at?: string
          date_time?: string
          description?: string | null
          event_date?: string | null
          event_end_date?: string | null
          id?: string
          is_active?: boolean
          is_virtual?: boolean
          key_investors?: string | null
          link?: string
          location?: string
          organizer?: string | null
          price_display?: string | null
          registration_deadline?: string | null
          source_platform?: string | null
          speakers?: Json
          tips?: string | null
          title?: string
          updated_at?: string
          venue?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          link: string | null
          message: string
          read: boolean
          title: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          link?: string | null
          message?: string
          read?: boolean
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          link?: string | null
          message?: string
          read?: boolean
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          country: string | null
          created_at: string
          email: string | null
          enabled_features: string[] | null
          founder_type: string | null
          full_name: string | null
          id: string
          notification_preferences: Json
          sector: string | null
          stage: string | null
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          enabled_features?: string[] | null
          founder_type?: string | null
          full_name?: string | null
          id: string
          notification_preferences?: Json
          sector?: string | null
          stage?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          country?: string | null
          created_at?: string
          email?: string | null
          enabled_features?: string[] | null
          founder_type?: string | null
          full_name?: string | null
          id?: string
          notification_preferences?: Json
          sector?: string | null
          stage?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_credits: {
        Row: {
          balance: number
          created_at: string
          lifetime_spent: number
          updated_at: string
          user_id: string
        }
        Insert: {
          balance?: number
          created_at?: string
          lifetime_spent?: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          balance?: number
          created_at?: string
          lifetime_spent?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vault_files: {
        Row: {
          category: string
          created_at: string
          description: string | null
          display_name: string | null
          file_size: number
          file_type: string
          filename: string
          id: string
          is_featured: boolean
          section: string
          storage_path: string
          updated_at: string
          user_id: string
        }
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          display_name?: string | null
          file_size?: number
          file_type?: string
          filename: string
          id?: string
          is_featured?: boolean
          section?: string
          storage_path: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          display_name?: string | null
          file_size?: number
          file_type?: string
          filename?: string
          id?: string
          is_featured?: boolean
          section?: string
          storage_path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      vault_identity: {
        Row: {
          created_at: string
          dna: Json
          profile: Json
          updated_at: string
          user_id: string
          voice: Json
        }
        Insert: {
          created_at?: string
          dna?: Json
          profile?: Json
          updated_at?: string
          user_id?: string
          voice?: Json
        }
        Update: {
          created_at?: string
          dna?: Json
          profile?: Json
          updated_at?: string
          user_id?: string
          voice?: Json
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "advisor" | "investor" | "founder"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "advisor", "investor", "founder"],
    },
  },
} as const
