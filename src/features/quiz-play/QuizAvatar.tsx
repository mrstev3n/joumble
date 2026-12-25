import { Avatar, AvatarPicker } from "../../ui/avatar/Avatar.tsx";
import type { QuizAvatarValue } from "../../../shared/quiz.ts";
import "./quiz-avatar.css";

export function QuizAvatar({
  avatar,
  name,
  className = "",
}: {
  avatar?: QuizAvatarValue;
  name: string;
  className?: string;
}) {
  return (
    <Avatar
      avatar={avatar}
      name={name}
      className={`quiz-avatar ${className}`}
    />
  );
}

export const QuizAvatarPicker = AvatarPicker;
