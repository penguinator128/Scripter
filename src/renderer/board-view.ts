/** How the node boards are being used. It's kept while another tab's in front. */
export interface BoardView {
  /** Lines cards up with the dots as you move them. */
  isSnapping: boolean;
  /** Shows the beats as a list instead of cards. */
  isList: boolean;
}

