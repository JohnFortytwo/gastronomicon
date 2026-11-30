/**
 * Canonical Gastronomicon schema. Column names match PostgreSQL exactly.
 * Do not rename `kitchen_` identifiers.
 */

export type RecipeCategory = "main" | "soup" | "side" | "dessert" | "starter"

export type RecipeVisibility = "private" | "kitchen" | "public"

export type CompanionRelationType = "side_dish" | "soup" | "dessert"

export type AiActionType = "url_import" | "photo_ocr" | "ai_menu_suggest" | (string & {})

export type KitchenRole = "admin" | "member"

export type KitchenJoinStatus = "pending" | "approved" | "rejected" | "cancelled"

export type KitchenNoticeKind = "join_requested" | "join_approved" | "join_rejected" | "removed"

export type KitchenHousehold = {
  id: string
  name: string
  description: string | null
  invite_code: string
  created_by: string | null
  listed: boolean
  created_at: string
}

export type KitchenProfile = {
  id: string
  household_id: string | null
  display_name: string | null
  default_adults: number
  default_kids: number
  default_gourmands: number
  badges: Record<string, string> | string[]
  name_sharing_consent_at: string | null
  created_at: string
}

export type KitchenRecipe = {
  id: string
  household_id: string | null
  title: string
  description: string | null
  category: RecipeCategory
  prep_time_mins: number | null
  cook_time_mins: number | null
  base_portions: number
  calories_per_portion: number | null
  kaloricke_tabulky_name: string | null
  is_public: boolean
  visibility: RecipeVisibility
  image_url: string | null
  source_url: string | null
  created_by: string | null
  created_at: string
}

export type KitchenRecipeIngredient = {
  id: string
  recipe_id: string
  name: string
  amount: number | null
  unit: string | null
  category: string | null
  is_hero: boolean
}

export type KitchenRecipeStep = {
  id: string
  recipe_id: string
  step_number: number
  instruction: string
}

export type KitchenRecipeCompanion = {
  recipe_id: string
  companion_id: string
  relation_type: CompanionRelationType
}

export type KitchenAiUsageLog = {
  id: string
  household_id: string | null
  user_id: string | null
  action_type: string
  created_at: string
}

type Relationship = {
  foreignKeyName: string
  columns: string[]
  isOneToOne?: boolean
  referencedRelation: string
  referencedColumns: string[]
}

type Table<Row extends Record<string, unknown>, Insert extends Record<string, unknown>, Update extends Record<string, unknown>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: Relationship[]
}

export type SharedProfile = {
  id: string
  nickname: string | null
}

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        SharedProfile,
        { id: string; nickname?: string | null },
        { nickname?: string | null }
      >
      kitchen_households: Table<
        KitchenHousehold,
        {
          id?: string
          name: string
          description?: string | null
          invite_code?: string
          created_by?: string | null
          listed?: boolean
          created_at?: string
        },
        {
          id?: string
          name?: string
          description?: string | null
          invite_code?: string
          created_by?: string | null
          listed?: boolean
          created_at?: string
        }
      >
      kitchen_profiles: Table<
        KitchenProfile,
        {
          id: string
          household_id?: string | null
          display_name?: string | null
          default_adults?: number
          default_kids?: number
          default_gourmands?: number
          badges?: Record<string, string> | string[]
          name_sharing_consent_at?: string | null
          created_at?: string
        },
        {
          id?: string
          household_id?: string | null
          display_name?: string | null
          default_adults?: number
          default_kids?: number
          default_gourmands?: number
          badges?: Record<string, string> | string[]
          name_sharing_consent_at?: string | null
          created_at?: string
        }
      >
      kitchen_recipes: Table<
        KitchenRecipe,
        {
          id?: string
          household_id?: string | null
          title: string
          description?: string | null
          category?: RecipeCategory
          prep_time_mins?: number | null
          cook_time_mins?: number | null
          base_portions?: number
          calories_per_portion?: number | null
          kaloricke_tabulky_name?: string | null
          is_public?: boolean
          visibility?: RecipeVisibility
          image_url?: string | null
          source_url?: string | null
          created_by?: string | null
          created_at?: string
        },
        {
          id?: string
          household_id?: string | null
          title?: string
          description?: string | null
          category?: RecipeCategory
          prep_time_mins?: number | null
          cook_time_mins?: number | null
          base_portions?: number
          calories_per_portion?: number | null
          kaloricke_tabulky_name?: string | null
          is_public?: boolean
          visibility?: RecipeVisibility
          image_url?: string | null
          source_url?: string | null
          created_by?: string | null
          created_at?: string
        }
      >
      kitchen_recipe_ingredients: Table<
        KitchenRecipeIngredient,
        {
          id?: string
          recipe_id: string
          name: string
          amount?: number | null
          unit?: string | null
          category?: string | null
          is_hero?: boolean
        },
        {
          id?: string
          recipe_id?: string
          name?: string
          amount?: number | null
          unit?: string | null
          category?: string | null
          is_hero?: boolean
        }
      >
      kitchen_recipe_steps: Table<
        KitchenRecipeStep,
        {
          id?: string
          recipe_id: string
          step_number: number
          instruction: string
        },
        {
          id?: string
          recipe_id?: string
          step_number?: number
          instruction?: string
        }
      >
      kitchen_recipe_companions: Table<
        KitchenRecipeCompanion,
        KitchenRecipeCompanion,
        Partial<KitchenRecipeCompanion>
      >
      kitchen_ai_usage_logs: Table<
        KitchenAiUsageLog,
        {
          id?: string
          household_id?: string | null
          user_id?: string | null
          action_type: string
          created_at?: string
        },
        {
          id?: string
          household_id?: string | null
          user_id?: string | null
          action_type?: string
          created_at?: string
        }
      >
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      kitchen_current_household_id: {
        Args: Record<string, never>
        Returns: string | null
      }
      kitchen_create_household: {
        Args: { household_name: string; household_description: string; name_sharing_consent: boolean }
        Returns: { household_id: string; created_name: string; invite_code: string }[]
      }
      kitchen_update_household: {
        Args: { target_household_id: string; household_name: string; household_description: string }
        Returns: undefined
      }
      kitchen_regenerate_invite: {
        Args: { target_household_id: string }
        Returns: string
      }
      kitchen_preview_invite: {
        Args: { invite_code: string }
        Returns: {
          household_id: string
          household_name: string
          household_description: string | null
          my_status: string
        }[]
      }
      kitchen_request_join: {
        Args: { invite_code: string; name_sharing_consent: boolean }
        Returns: string
      }
      kitchen_cancel_request: {
        Args: { target_request_id: string }
        Returns: undefined
      }
      kitchen_approve_request: {
        Args: { target_request_id: string }
        Returns: undefined
      }
      kitchen_reject_request: {
        Args: { target_request_id: string }
        Returns: undefined
      }
      kitchen_remove_member: {
        Args: { target_household_id: string; target_user_id: string }
        Returns: undefined
      }
      kitchen_leave_household: {
        Args: { target_household_id: string }
        Returns: undefined
      }
      kitchen_transfer_admin: {
        Args: { target_household_id: string; target_user_id: string }
        Returns: undefined
      }
      kitchen_record_name_consent: {
        Args: { target_household_id: string; name_sharing_consent: boolean }
        Returns: string
      }
      kitchen_list_my_kitchens: {
        Args: Record<string, never>
        Returns: {
          household_id: string
          household_name: string
          household_description: string | null
          invite_code: string
          member_role: string
          consent_at: string | null
        }[]
      }
      kitchen_list_my_requests: {
        Args: Record<string, never>
        Returns: {
          request_id: string
          household_id: string
          household_name: string
          created_at: string
        }[]
      }
      kitchen_list_members: {
        Args: { target_household_id: string }
        Returns: { user_id: string; display_name: string; is_self: boolean; member_role: string }[]
      }
      kitchen_list_requests: {
        Args: { target_household_id: string }
        Returns: { request_id: string; display_name: string; created_at: string }[]
      }
      kitchen_list_notifications: {
        Args: Record<string, never>
        Returns: {
          notification_id: string
          kind: string
          household_name: string
          actor_name: string | null
          created_at: string
          read_at: string | null
        }[]
      }
      kitchen_mark_notifications_read: {
        Args: Record<string, never>
        Returns: undefined
      }
      kitchen_has_unread: {
        Args: Record<string, never>
        Returns: boolean
      }
      kitchen_has_membership: {
        Args: Record<string, never>
        Returns: boolean
      }
      kitchen_insert_recipe: {
        Args: {
          recipe_title: string
          recipe_description: string | null
          recipe_category: string
          recipe_prep_time_mins: number | null
          recipe_cook_time_mins: number | null
          recipe_base_portions: number
          recipe_calories_per_portion: number | null
          recipe_kaloricke_tabulky_name: string | null
          recipe_visibility: string
          recipe_image_url: string | null
          recipe_source_url: string | null
        }
        Returns: string
      }
      kitchen_co_member_ids: {
        Args: Record<string, never>
        Returns: { user_id: string }[]
      }
    }
  }
}
